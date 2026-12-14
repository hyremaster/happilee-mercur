import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

/**
 * A Razorpay payment session is paid into the account of `data.seller_id`, and
 * that value comes from the client. It must be the store that owns the cart's
 * items, or a shopper could pay into a different store's account and still have
 * the order placed.
 */

// Medusa provider ids are `pp_<identifier>_<id>`.
const RAZORPAY_PROVIDER_PREFIX = "pp_razorpay_"

export type CartSellerSession = {
  provider_id?: string | null
  data?: Record<string, unknown> | null
}

export function isSessionSellerMismatch(
  providerId: string,
  sessionSellerId: unknown,
  cartSellerIds: string[]
): boolean {
  if (!providerId.startsWith(RAZORPAY_PROVIDER_PREFIX)) {
    return false
  }
  return !(
    cartSellerIds.length === 1 && cartSellerIds[0] === sessionSellerId
  )
}

export async function getCartSellerIds(
  container: MedusaContainer,
  cartId: string
): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: ["id", "items.variant.product.seller.id"],
    filters: { id: cartId },
  })
  const cart = carts[0] as
    | {
        items?: ({
          variant?: {
            product?: { seller?: { id?: string } | null } | null
          } | null
        } | null)[]
      }
    | undefined

  return Array.from(
    new Set(
      (cart?.items ?? [])
        .map((item) => item?.variant?.product?.seller?.id)
        .filter((id): id is string => !!id)
    )
  )
}

export async function assertPaymentSessionSeller(
  container: MedusaContainer,
  cartId: string,
  sessions: CartSellerSession[]
): Promise<void> {
  const razorpay = sessions.filter((s) =>
    s.provider_id?.startsWith(RAZORPAY_PROVIDER_PREFIX)
  )
  if (!razorpay.length) {
    return
  }

  const sellerIds = await getCartSellerIds(container, cartId)
  for (const session of razorpay) {
    if (
      isSessionSellerMismatch(
        session.provider_id as string,
        session.data?.seller_id,
        sellerIds
      )
    ) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The payment session does not belong to this cart's store."
      )
    }
  }
}
