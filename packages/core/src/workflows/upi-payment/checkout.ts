import { MedusaContainer } from "@medusajs/framework/types"
import {
  StoreUpiIntentStatus,
  StoreUpiIntentStatusResponse,
  UpiAttemptStatus,
  UpiCheckoutDTO,
  UpiCheckoutStatus,
} from "@mercurjs/types"

import { canUseCart, findOrderGroupId, loadUpiCart, UpiCart } from "./cart"
import { UpiError } from "./errors"
import { findStoreRazorpayAccount } from "./gateway"
import { fetchOrderPayments, findLivePayment } from "./razorpay-client"
import {
  assertNotProcessing,
  getCheckout,
  listAttempts,
  updateCheckout,
  withUpiCartLock,
} from "./store"

/** An idle checkout with nothing paid releases the cart after this. */
export const STALE_CHECKOUT_MS = 15 * 60 * 1000

export function isStale(row: UpiCheckoutDTO): boolean {
  return (
    Date.now() - new Date(row.last_intent_at).getTime() >= STALE_CHECKOUT_MS
  )
}

async function assertOwnedCart(
  container: MedusaContainer,
  cartId: string,
  customerId: string
): Promise<UpiCart> {
  const cart = await loadUpiCart(container, cartId)
  if (!cart) {
    throw new UpiError(404, "CART_NOT_FOUND", "Cart not found.")
  }
  const row = await getCheckout(container, { cart_id: cartId })
  if (!canUseCart(cart, customerId, row?.customer_id)) {
    throw new UpiError(403, "FORBIDDEN", "This cart is not yours.")
  }
  return cart
}

async function hasLivePayment(
  container: MedusaContainer,
  row: UpiCheckoutDTO
): Promise<boolean> {
  const account = await findStoreRazorpayAccount(
    container,
    row.seller_id,
    row.key_id
  )
  if (!account) {
    // Cannot ask Razorpay, so cannot rule out a payment.
    return true
  }
  return !!findLivePayment(
    await fetchOrderPayments(account, row.razorpay_order_id)
  )
}

/** Read-only: the storefront polls this; it never completes an order. */
export async function getUpiIntentStatus(
  container: MedusaContainer,
  cartId: string,
  customerId: string
): Promise<StoreUpiIntentStatusResponse> {
  const cart = await assertOwnedCart(container, cartId, customerId)
  const row = await getCheckout(container, { cart_id: cartId })
  const latest = row ? (await listAttempts(container, row.id))[0] : undefined

  const base = {
    cart_id: cartId,
    razorpay_order_id: row?.razorpay_order_id ?? null,
    payment_id: latest?.razorpay_payment_id ?? null,
    order_group_id: row?.order_group_id ?? null,
    reason: null,
  }

  if (cart.completed_at) {
    // A UPI payment may have landed on a cart ordered another way.
    if (row?.status === UpiCheckoutStatus.AMOUNT_MISMATCH) {
      return { ...base, status: "failed", reason: "contact_support" }
    }
    return {
      ...base,
      status: "paid",
      order_group_id:
        base.order_group_id ??
        (await findOrderGroupId(container, cartId, cart.customer_id)),
    }
  }
  if (!row) {
    return { ...base, status: "not_started" }
  }

  let status: StoreUpiIntentStatus = "pending"
  let reason: StoreUpiIntentStatusResponse["reason"] = null
  switch (row.status) {
    case UpiCheckoutStatus.COMPLETED:
    case UpiCheckoutStatus.COMPLETION_FAILED:
      status = "processing"
      break
    case UpiCheckoutStatus.AMOUNT_MISMATCH:
      status = "failed"
      reason = "contact_support"
      break
    case UpiCheckoutStatus.CANCELLED:
      status = "cancelled"
      break
    case UpiCheckoutStatus.EXPIRED:
      status = "expired"
      break
    default:
      if (latest?.status === UpiAttemptStatus.CAPTURED) {
        status = "processing"
      } else if (latest?.status === UpiAttemptStatus.FAILED) {
        status = "failed"
        reason = "payment_failed"
      } else if (latest?.status === UpiAttemptStatus.REFUND_REQUIRED) {
        status = "failed"
        reason = "contact_support"
      }
  }
  return { ...base, status, reason }
}

/** Release the cart so it can be edited or paid another way. */
export async function cancelUpiIntent(
  container: MedusaContainer,
  cartId: string,
  customerId: string
): Promise<{ cart_id: string; status: "not_started" | "cancelled" | "expired" }> {
  await assertOwnedCart(container, cartId, customerId)

  return withUpiCartLock(container, cartId, async () => {
    const row = await getCheckout(container, { cart_id: cartId })
    if (!row) {
      return { cart_id: cartId, status: "not_started" as const }
    }
    if (row.status === UpiCheckoutStatus.CANCELLED) {
      return { cart_id: cartId, status: "cancelled" as const }
    }
    if (row.status === UpiCheckoutStatus.EXPIRED) {
      return { cart_id: cartId, status: "expired" as const }
    }
    assertNotProcessing(row)

    if (await hasLivePayment(container, row)) {
      throw new UpiError(
        409,
        "PAYMENT_IN_PROGRESS",
        "A payment has been made. Waiting for confirmation."
      )
    }
    await updateCheckout(container, row.id, {
      status: UpiCheckoutStatus.CANCELLED,
    })
    return { cart_id: cartId, status: "cancelled" as const }
  })
}

/**
 * Expires an idle active checkout when Razorpay shows nothing paid.
 * Returns true when the cart is now free.
 */
export async function expireIfStale(
  container: MedusaContainer,
  cartId: string
): Promise<boolean> {
  return withUpiCartLock(container, cartId, async () => {
    const row = await getCheckout(container, { cart_id: cartId })
    if (!row || row.status !== UpiCheckoutStatus.ACTIVE || !isStale(row)) {
      return false
    }
    if (await hasLivePayment(container, row)) {
      return false
    }
    await updateCheckout(container, row.id, {
      status: UpiCheckoutStatus.EXPIRED,
    })
    return true
  })
}
