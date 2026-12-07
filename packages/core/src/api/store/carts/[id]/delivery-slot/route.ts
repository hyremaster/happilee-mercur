import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { ICartModuleService } from "@medusajs/framework/types"
import { DeliverySlotPromiseType } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  parseSlotKey,
} from "../../../../../modules/delivery-slot"
import {
  holdDeliverySlotWorkflow,
  releaseDeliverySlotHoldWorkflow,
  resolveCartDeliveryContext,
  resolveWithin12hForLocation,
} from "../../../../../workflows/delivery-slot"
import { StoreHoldDeliverySlotType } from "./validators"

/**
 * POST /store/carts/:id/delivery-slot
 *
 * Places (or replaces) a 15-minute capacity hold for `cart_id` on `body.key`
 * (FR-SLOT-004, D-027) and stamps `cart.metadata.delivery_slot_key` so checkout
 * can still detect an expired hold even after the cleanup job purges it.
 */
export const POST = async (
  req: MedusaRequest<StoreHoldDeliverySlotType>,
  res: MedusaResponse
) => {
  const cartId = req.params.id
  const { key } = req.validatedBody

  const ctx = await resolveCartDeliveryContext(req.scope, cartId)
  if (!ctx.deliverable) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, ctx.reason)
  }
  if (!ctx.location_id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "No fulfilling branch could be resolved for this cart."
    )
  }

  const parsed = parseSlotKey(key)
  if (parsed.stock_location_id !== ctx.location_id) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This delivery slot does not belong to the branch serving your address."
    )
  }

  const timezone = ctx.location_detail?.timezone || DEFAULT_SLOT_TIMEZONE
  let virtualSlot:
    | {
        capacity: number
        starts_at: Date
        ends_at: Date
        promise_type: DeliverySlotPromiseType
      }
    | undefined

  if (parsed.is_within_12h) {
    const within12h = await resolveWithin12hForLocation(
      req.scope,
      ctx.location_id,
      ctx.location_detail,
      { exclude_cart_id: cartId }
    )
    if (!within12h) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Within-12-hours delivery is not enabled for this branch."
      )
    }
    if (within12h.key !== key) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This within-12-hours option is out of date. Please refresh available slots."
      )
    }
    virtualSlot = {
      capacity: within12h.capacity,
      starts_at: within12h.starts_at,
      ends_at: within12h.ends_at,
      promise_type: within12h.promise_type,
    }
  }

  const { result: hold } = await holdDeliverySlotWorkflow(req.scope).run({
    input: {
      slot_key: key,
      cart_id: cartId,
      timezone,
      ...(virtualSlot ? { virtual_slot: virtualSlot } : {}),
    },
  })

  const cartModule = req.scope.resolve<ICartModuleService>(Modules.CART)
  await cartModule.updateCarts(cartId, {
    metadata: {
      ...(ctx.cart.metadata ?? {}),
      delivery_slot_key: hold.slot_key,
      delivery_slot_promise_type: hold.promise_type,
    },
  })

  res.status(200).json({
    hold: {
      id: hold.id,
      key: hold.slot_key,
      stock_location_id: hold.stock_location_id,
      starts_at: hold.starts_at,
      ends_at: hold.ends_at,
      promise_type: hold.promise_type,
      expires_at: hold.expires_at,
    },
  })
}

/**
 * DELETE /store/carts/:id/delivery-slot
 *
 * Releases the cart's current slot hold and clears the stamped slot metadata
 * (e.g. when a customer switches from delivery to store pickup).
 */
export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const cartId = req.params.id
  const ctx = await resolveCartDeliveryContext(req.scope, cartId)

  const { result } = await releaseDeliverySlotHoldWorkflow(req.scope).run({
    input: { cart_id: cartId },
  })

  const nextMetadata = { ...(ctx.cart.metadata ?? {}) }
  delete nextMetadata.delivery_slot_key
  delete nextMetadata.delivery_slot_promise_type
  const cartModule = req.scope.resolve<ICartModuleService>(Modules.CART)
  await cartModule.updateCarts(cartId, { metadata: nextMetadata })

  res.status(200).json({ released: result.released > 0 })
}
