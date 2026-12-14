import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import { assertPaymentSessionSeller } from "../../../workflows/cart/utils/payment-session-seller"
import { assertSaleRulesForCart } from "../../../workflows/sale-rules/utils/assert-sale-rules"
import { assertVariantsAvailable } from "../../../workflows/variant-availability/steps/validate-variants-available"
import { assertCartPaymentProviderAllowed } from "../payment-rules"
import { checkCartDeliveryAvailability } from "./delivery"

/**
 * Everything that must hold before a cart may become an order. Run by
 * POST /store/carts/:id/complete, and by the UPI intent flow before any money
 * is taken (it completes carts without going through that route).
 */
export async function assertCartReadyForOrder(
  container: MedusaContainer,
  cartId: string
): Promise<void> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  // Items the vendor marked unavailable after they entered the cart must not
  // be ordered. Checked before delivery: the shopper can act on it directly
  // (remove the item), unlike an address problem.
  const { data: cartItemRows } = await query.graph({
    entity: "cart",
    fields: ["items.variant_id"],
    filters: { id: cartId },
  })
  const cartItems =
    (
      cartItemRows[0] as
        | { items?: ({ variant_id?: string | null } | null)[] }
        | undefined
    )?.items ?? []
  await assertVariantsAvailable(
    container,
    cartItems.map((item) => item?.variant_id)
  )
  // Quantity limits may have been lowered since the items were added.
  await assertSaleRulesForCart(container, cartId)

  // The payment method must still be one every store in the cart offers: a
  // session started before the store changed its payment settings (or one
  // created around the storefront) must not become an order.
  const { data: sessionRows } = await query.graph({
    entity: "cart",
    fields: [
      "payment_collection.payment_sessions.provider_id",
      "payment_collection.payment_sessions.data",
    ],
    filters: { id: cartId },
  })
  const sessions = (
    (
      sessionRows[0] as
        | {
            payment_collection?: {
              payment_sessions?: ({
                provider_id?: string
                data?: Record<string, unknown> | null
              } | null)[]
            } | null
          }
        | undefined
    )?.payment_collection?.payment_sessions ?? []
  ).filter(
    (
      session
    ): session is {
      provider_id: string
      data?: Record<string, unknown> | null
    } => !!session?.provider_id
  )
  for (const providerId of new Set(sessions.map((s) => s.provider_id))) {
    await assertCartPaymentProviderAllowed(container, cartId, providerId)
  }
  await assertPaymentSessionSeller(container, cartId, sessions)

  // Gate completion on Area Sense delivery availability: every seller in the
  // cart must serve the shipping location, else we stop before placing orders.
  const availability = await checkCartDeliveryAvailability(container, cartId, {
    requireServingBranch: true,
  })
  if (!availability.deliverable) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      availability.reason ?? "Delivery is not available to the selected address."
    )
  }
}
