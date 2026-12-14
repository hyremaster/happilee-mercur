import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import {
  findSharedRazorpayWebhookSecret,
  generateWebhookSecret,
  syncRazorpayWebhook,
} from "../../api/vendor/store-onboarding/helpers"
import type MarketplaceProfileModuleService from "../../modules/marketplace-profile/service"
import { UpiError } from "./errors"
import { findStoreRazorpayAccount } from "./gateway"

const UPI_WEBHOOK_PATH = "/hooks/razorpay-upi"
const UPI_WEBHOOK_EVENTS: Record<string, boolean> = {
  "payment.captured": true,
  "payment.failed": true,
}

export type StoreUpiIntentSetting = {
  upi_intent_enabled: boolean
  webhook_url: string | null
  /** False means the webhook has to be added in the Razorpay dashboard. */
  webhook_registered: boolean
  warning?: string
}

/**
 * Turns UPI intent on or off for a store and, when turning it on, registers the
 * dedicated webhook on the store's Razorpay account.
 */
export async function setStoreUpiIntent(
  container: MedusaContainer,
  sellerId: string,
  input: { enabled: boolean; webhook_secret?: string }
): Promise<StoreUpiIntentSetting> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const account = await findStoreRazorpayAccount(container, sellerId)
  if (!account) {
    throw new UpiError(
      400,
      "NO_RAZORPAY_GATEWAY",
      "This store has no active Razorpay gateway."
    )
  }
  const gateway = await service.retrieveStorePaymentGateway(account.gateway_id)
  const credentials = (gateway.credentials ?? {}) as Record<string, unknown>
  const metadata = (gateway.metadata ?? {}) as Record<string, unknown>

  if (!input.enabled) {
    await service.updateStorePaymentGateways({
      id: account.gateway_id,
      metadata: { ...metadata, upi_intent_enabled: false },
    })
    return {
      upi_intent_enabled: false,
      webhook_url: null,
      webhook_registered: false,
    }
  }

  // Stores sharing a Razorpay account share its one webhook per URL.
  const secret =
    input.webhook_secret ??
    account.webhook_secret ??
    (await findSharedRazorpayWebhookSecret(
      service,
      account.key_id,
      account.gateway_id
    )) ??
    generateWebhookSecret()

  const base = process.env.BACKEND_PUBLIC_URL?.replace(/\/+$/, "")
  const webhookUrl = base ? `${base}${UPI_WEBHOOK_PATH}` : null
  let webhookId: string | null = null
  let warning: string | undefined

  if (!webhookUrl) {
    warning = "BACKEND_PUBLIC_URL is not set: add the webhook by hand."
  } else {
    try {
      webhookId = await syncRazorpayWebhook(
        account.key_id,
        account.key_secret,
        webhookUrl,
        secret,
        UPI_WEBHOOK_EVENTS
      )
    } catch (error) {
      logger.warn(
        `[upi-intent] webhook registration failed for store ${sellerId}: ${(error as Error).message}`
      )
      warning =
        "Razorpay did not register the webhook: add it by hand and send its secret as webhook_secret."
    }
  }

  await service.updateStorePaymentGateways({
    id: account.gateway_id,
    credentials: {
      ...credentials,
      ...(input.webhook_secret
        ? { upi_webhook_secret: input.webhook_secret }
        : credentials.webhook_secret
          ? {}
          : { webhook_secret: secret }),
    },
    metadata: {
      ...metadata,
      upi_intent_enabled: true,
      ...(webhookId ? { razorpay_upi_webhook_id: webhookId } : {}),
    },
  })

  return {
    upi_intent_enabled: true,
    webhook_url: webhookUrl,
    webhook_registered: !!webhookId,
    ...(warning ? { warning } : {}),
  }
}
