import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
  MiddlewareRoute,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { UpiCheckoutStatus } from "@mercurjs/types"

import { expireIfStale, isStale } from "../../../workflows/upi-payment/checkout"
import { getCheckout } from "../../../workflows/upi-payment/store"

// A completed cart is Medusa's to guard, and /complete on it must still
// return the order.
const OPEN_STATUSES: string[] = [
  UpiCheckoutStatus.COMPLETED,
  UpiCheckoutStatus.CANCELLED,
  UpiCheckoutStatus.EXPIRED,
]

/**
 * Refuse cart changes and client-side completion while a UPI payment may be in
 * flight. Carts that never used UPI intent pass straight through.
 */
export async function assertCartNotFrozen(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
  cartId: string | undefined
) {
  try {
    if (!cartId) {
      return next()
    }
    const row = await getCheckout(req.scope, { cart_id: cartId })
    if (!row || OPEN_STATUSES.includes(row.status)) {
      return next()
    }
    if (row.status === UpiCheckoutStatus.ACTIVE && isStale(row)) {
      try {
        if (await expireIfStale(req.scope, cartId)) {
          return next()
        }
      } catch (error) {
        req.scope
          .resolve(ContainerRegistrationKeys.LOGGER)
          .warn(
            `[upi-freeze] expiry check failed for cart ${cartId}: ${(error as Error).message}`
          )
      }
    }
    res.status(409).json({
      type: "not_allowed",
      code: "CART_LOCKED_FOR_UPI",
      message:
        "A UPI payment is in progress for this cart. Cancel it before changing the cart.",
    })
  } catch (error) {
    next(error)
  }
}

const freezeCart = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => assertCartNotFrozen(req, res, next, req.params.id)

/** Every store route that can change a cart's total, items or payment. */
const FROZEN_ROUTES: [("POST" | "DELETE")[], string][] = [
  [["POST"], "/store/carts/:id"],
  [["POST"], "/store/carts/:id/line-items"],
  [["POST", "DELETE"], "/store/carts/:id/line-items/:line_id"],
  [["POST", "DELETE"], "/store/carts/:id/promotions"],
  [["POST"], "/store/carts/:id/shipping-methods"],
  [["POST", "DELETE"], "/store/carts/:id/delivery-slot"],
  [["POST"], "/store/carts/:id/customer"],
  [["POST"], "/store/carts/:id/taxes"],
  [["POST"], "/store/carts/:id/complete"],
]

export const storeCartUpiFreezeMiddlewares: MiddlewareRoute[] =
  FROZEN_ROUTES.map(([method, matcher]) => ({
    method,
    matcher,
    middlewares: [freezeCart],
  }))
