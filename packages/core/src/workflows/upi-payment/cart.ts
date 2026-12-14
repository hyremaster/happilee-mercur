import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MathBN } from "@medusajs/framework/utils"

export const RAZORPAY_PROVIDER_ID = "pp_razorpay_razorpay"

export type UpiCartSession = {
  id: string
  provider_id: string
  status: string
  data?: {
    order_id?: string
    key_id?: string
    amount?: number
    currency?: string
    seller_id?: string
  } | null
}

export type UpiCart = {
  id: string
  customer_id: string | null
  email: string | null
  total: number
  currency_code: string
  completed_at: string | Date | null
  customer?: {
    email?: string | null
    phone?: string | null
    has_account?: boolean | null
  } | null
  shipping_address?: { phone?: string | null } | null
  payment_collection?: {
    payment_sessions?: (UpiCartSession | null)[] | null
    payments?: ({ payment_session_id?: string | null } | null)[] | null
  } | null
}

export async function loadUpiCart(
  container: MedusaContainer,
  cartId: string
): Promise<UpiCart | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "customer_id",
      "email",
      "total",
      "currency_code",
      "completed_at",
      "customer.email",
      "customer.phone",
      "customer.has_account",
      "shipping_address.phone",
      "payment_collection.payment_sessions.id",
      "payment_collection.payment_sessions.provider_id",
      "payment_collection.payment_sessions.status",
      "payment_collection.payment_sessions.data",
      "payment_collection.payments.payment_session_id",
    ],
    filters: { id: cartId },
  })
  return (data[0] as unknown as UpiCart) ?? null
}

/**
 * Whether a signed-in customer may pay for this cart. Medusa moves a cart to a
 * guest customer when its email differs from the account's, so a guest cart is
 * accepted too, but then only from whoever started its UPI checkout.
 */
export function canUseCart(
  cart: UpiCart,
  customerId: string,
  checkoutCustomerId?: string | null
): boolean {
  if (cart.customer_id === customerId) {
    return true
  }
  if (cart.customer?.has_account !== false) {
    return false
  }
  return !checkoutCustomerId || checkoutCustomerId === customerId
}

export function pendingSessions(cart: UpiCart): UpiCartSession[] {
  return (cart.payment_collection?.payment_sessions ?? []).filter(
    (s): s is UpiCartSession => s?.status === "pending"
  )
}

/** Cart totals are in rupees; Razorpay works in paise. */
export function toPaise(total: UpiCart["total"]): number {
  return Math.round(MathBN.convert(total).toNumber() * 100)
}

/** Order groups cannot be filtered by cart_id, so match among the customer's. */
export async function findOrderGroupId(
  container: MedusaContainer,
  cartId: string,
  customerId: string | null
): Promise<string | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order_group",
    fields: ["id", "cart_id"],
    filters: { customer_id: customerId },
  })
  const groups = data as unknown as { id: string; cart_id?: string | null }[]
  return groups.find((g) => g.cart_id === cartId)?.id ?? null
}
