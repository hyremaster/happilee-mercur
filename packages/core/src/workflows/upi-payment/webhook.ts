import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { UpiAttemptStatus } from "@mercurjs/types"

import { completeUpiCart, CompleteUpiCartOutcome } from "./complete-upi-cart"
import { UpiCartBusyError } from "./errors"
import { findStoreRazorpayAccount } from "./gateway"
import {
  isUpiFlowPayment,
  RazorpayPayment,
  verifyWebhookSignature,
} from "./razorpay-client"
import { getCheckout, setAttemptStatus } from "./store"

export type UpiWebhookInput = {
  rawBody?: Buffer | string
  signature?: string
  body: unknown
}

export type UpiWebhookResult = {
  status: 200 | 400 | 500 | 503
  outcome: string
}

/** 200 means "do not retry"; 5xx only when a retry can succeed. */
function statusFor(
  result: CompleteUpiCartOutcome
): UpiWebhookResult["status"] {
  switch (result.outcome) {
    case "not_captured":
    case "completion_failed":
      return 500
    default:
      return 200
  }
}

/**
 * The dedicated UPI intent webhook. Every store has its own Razorpay account,
 * so the signing secret is found through the checkout the event names; nothing
 * is changed until the signature over the raw body checks out.
 */
export async function handleUpiWebhook(
  container: MedusaContainer,
  { rawBody, signature, body }: UpiWebhookInput
): Promise<UpiWebhookResult> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  if (!signature || !rawBody) {
    return { status: 400, outcome: "missing_signature" }
  }
  const event = body as
    | {
        event?: string
        payload?: { payment?: { entity?: RazorpayPayment } }
      }
    | undefined
  if (!event?.event) {
    return { status: 400, outcome: "malformed" }
  }

  const payment = event.payload?.payment?.entity
  // Standard Checkout and other events are not this webhook's business.
  if (!payment?.order_id || !isUpiFlowPayment(payment)) {
    return { status: 200, outcome: "ignored" }
  }
  const tag = `[upi-webhook][${event.event}][${payment.id}]`

  try {
    const row = await getCheckout(container, {
      razorpay_order_id: payment.order_id,
    })
    if (!row) {
      // Saved before Razorpay is ever called, so this cannot be a race.
      logger.warn(`${tag} no UPI checkout for order ${payment.order_id}`)
      return { status: 200, outcome: "checkout_not_found" }
    }

    const account = await findStoreRazorpayAccount(
      container,
      row.seller_id,
      row.key_id
    )
    if (!account?.webhook_secret) {
      logger.error(
        `${tag} no webhook secret for store ${row.seller_id}; rejecting`
      )
      return { status: 500, outcome: "secret_not_configured" }
    }
    if (!verifyWebhookSignature(rawBody, signature, account.webhook_secret)) {
      logger.warn(`${tag} invalid signature`)
      return { status: 400, outcome: "invalid_signature" }
    }

    if (event.event === "payment.captured") {
      const result = await completeUpiCart(container, {
        cartId: row.cart_id,
        paymentId: payment.id,
        source: "webhook",
      })
      logger.info(`${tag} ${result.outcome}`)
      return { status: statusFor(result), outcome: result.outcome }
    }

    if (event.event === "payment.failed") {
      await setAttemptStatus(
        container,
        row,
        payment.id,
        UpiAttemptStatus.FAILED,
        {
          code: payment.error_code,
          description: payment.error_description,
        }
      )
      return { status: 200, outcome: "failed_recorded" }
    }

    return { status: 200, outcome: "ignored" }
  } catch (error) {
    if (error instanceof UpiCartBusyError) {
      return { status: 503, outcome: "busy" }
    }
    logger.error(`${tag} ${(error as Error).message}`)
    return { status: 500, outcome: "error" }
  }
}
