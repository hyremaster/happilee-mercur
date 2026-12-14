import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
  MiddlewareRoute,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { DeliverySlotPromiseType, MercurModules } from "@mercurjs/types"

import {
  DEFAULT_SLOT_HOLD_TTL_MINUTES,
  DeliverySlotModuleService,
} from "../../../modules/delivery-slot"
import { assertPaymentSessionSeller } from "../../../workflows/cart/utils/payment-session-seller"
import { assertCartPaymentProviderAllowed } from "../payment-rules"

/**
 * Refreshes an active delivery-slot hold's TTL when payment is initiated so
 * the hold doesn't expire mid-gateway (P06 §3, D-027). Expired holds are left
 * untouched so completion enforces capacity re-validation.
 */
async function refreshActiveSlotHold(req: MedusaRequest, cartId: string) {
  const slotService = req.scope.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const hold = await slotService.getHoldByCartId(cartId)
  if (!hold) {
    return
  }
  const now = new Date()
  if (new Date(hold.expires_at).getTime() <= now.getTime()) {
    return
  }
  const refreshedExpiry = new Date(
    now.getTime() + DEFAULT_SLOT_HOLD_TTL_MINUTES * 60 * 1000
  )
  await slotService.updateSlotHolds({
    id: hold.id,
    expires_at: refreshedExpiry,
    promise_type: hold.promise_type as DeliverySlotPromiseType,
  })
}

/**
 * Refuse to start a payment session with a method the cart's store did not
 * enable (e.g. COD on an online-only store). Medusa's route only checks that
 * the provider is enabled for the region.
 */
async function enforceStorePaymentProvider(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const body = req.body as
      | { provider_id?: unknown; data?: Record<string, unknown> | null }
      | undefined
    const providerId = body?.provider_id
    if (typeof providerId !== "string" || !providerId) {
      // Let Medusa's own validation report the missing provider.
      return next()
    }

    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "payment_collection",
      fields: ["id", "cart.id"],
      filters: { id: req.params.id },
    })
    const cartId = (data[0] as { cart?: { id?: string } | null } | undefined)
      ?.cart?.id
    if (!cartId) {
      return next()
    }

    await assertCartPaymentProviderAllowed(req.scope, cartId, providerId)
    await assertPaymentSessionSeller(req.scope, cartId, [
      { provider_id: providerId, data: body?.data },
    ])
    await refreshActiveSlotHold(req, cartId)
    return next()
  } catch (e) {
    return next(e)
  }
}

export const storePaymentCollectionsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/store/payment-collections/:id/payment-sessions",
    middlewares: [enforceStorePaymentProvider],
  },
]
