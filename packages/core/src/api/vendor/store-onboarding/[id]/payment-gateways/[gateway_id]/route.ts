import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, StorePaymentGatewayDTO } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import { VendorUpdatePaymentGatewayType } from "../../../validators"
import {
  assertStoreOwnership,
  deactivateSiblingGateways,
  isMaskedSecret,
  keepOperatorUpiSettings,
  maskGateway,
  prepareRazorpayGatewayForSave,
  validateGatewayCredentials,
} from "../../../helpers"

// Load the gateway row and verify it belongs to the target store.
async function assertGatewayInStore(
  service: MarketplaceProfileModuleService,
  sellerId: string,
  gatewayId: string
): Promise<StorePaymentGatewayDTO> {
  let gateway: StorePaymentGatewayDTO | undefined
  try {
    gateway = (await service.retrieveStorePaymentGateway(
      gatewayId
    )) as StorePaymentGatewayDTO
  } catch {
    gateway = undefined
  }
  if (!gateway || gateway.seller_id !== sellerId) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Payment gateway not found."
    )
  }
  return gateway
}

// POST /vendor/store-onboarding/:id/payment-gateways/:gateway_id — update one.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdatePaymentGatewayType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const gatewayId = req.params.gateway_id
  await assertStoreOwnership(req, sellerId)

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const existing = await assertGatewayInStore(service, sellerId, gatewayId)
  const { label, is_active, credentials, metadata } = req.validatedBody

  // Validate new (unmasked) credentials against the provider before saving.
  // Masked round-trips are a no-op inside the helper.
  await validateGatewayCredentials(existing.gateway, credentials)

  // Single-active invariant: deactivate siblings before activating this one.
  if (is_active === true) {
    await deactivateSiblingGateways(
      service,
      sellerId,
      existing.gateway,
      gatewayId
    )
  }

  // Credentials whose secret is masked (the client is echoing a masked read
  // back) are treated as "unchanged" and skipped, so the stored raw secret is
  // never clobbered with the mask.
  const credentialsMasked = isMaskedSecret(credentials?.key_secret)

  // When new (unmasked) Razorpay credentials are supplied, re-register the
  // webhook — reusing the previously-stored secret so Razorpay and our DB stay
  // in sync — and fold the resulting webhook metadata into the row.
  let nextCredentials = credentials
  let webhookMetadata: Record<string, unknown> = {}
  if (credentials !== undefined && !credentialsMasked) {
    const prevSecret =
      (existing.credentials as Record<string, unknown> | null)?.webhook_secret
    const prepared = await prepareRazorpayGatewayForSave(
      service,
      existing.gateway,
      credentials as Record<string, unknown>,
      {
        previousWebhookSecret:
          typeof prevSecret === "string" ? prevSecret : undefined,
        gatewayId,
      }
    )
    nextCredentials = prepared.credentials as typeof credentials
    webhookMetadata = prepared.metadata
  }

  const mergedMetadata =
    metadata !== undefined
      ? { ...(metadata ?? {}), ...webhookMetadata }
      : Object.keys(webhookMetadata).length > 0
        ? {
            ...((existing.metadata as Record<string, unknown> | null) ?? {}),
            ...webhookMetadata,
          }
        : undefined

  const saved = keepOperatorUpiSettings(existing, {
    credentials:
      credentials !== undefined && !credentialsMasked
        ? nextCredentials
        : undefined,
    metadata: mergedMetadata,
  })

  const updated = await service.updateStorePaymentGateways({
    id: gatewayId,
    ...(label !== undefined ? { label } : {}),
    ...(is_active !== undefined ? { is_active } : {}),
    ...(saved.credentials !== undefined
      ? { credentials: saved.credentials }
      : {}),
    ...(saved.metadata !== undefined ? { metadata: saved.metadata } : {}),
  })

  res.json({ payment_gateway: maskGateway(updated) })
}

// DELETE /vendor/store-onboarding/:id/payment-gateways/:gateway_id — remove one.
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const gatewayId = req.params.gateway_id
  await assertStoreOwnership(req, sellerId)

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  await assertGatewayInStore(service, sellerId, gatewayId)
  await service.deleteStorePaymentGateways(gatewayId)

  res.json({ id: gatewayId, object: "payment_gateway", deleted: true })
}
