import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  UpiAttemptStatus,
  UpiCheckoutDTO,
  UpiCheckoutStatus,
} from "@mercurjs/types"

import { getCartSellerIds } from "../cart/utils/payment-session-seller"
import {
  findOrderGroupId,
  loadUpiCart,
  pendingSessions,
  toPaise,
  UpiCart,
} from "./cart"
import { findStoreRazorpayAccount } from "./gateway"
import { recordMissingPayment, runSplitCompletion } from "./medusa-deps"
import { fetchPayment, isUpiFlowPayment } from "./razorpay-client"
import {
  getCheckout,
  MAX_COMPLETION_ATTEMPTS,
  setAttemptStatus,
  updateCheckout,
  withUpiCartLock,
} from "./store"

export type CompleteUpiCartOutcome =
  | { outcome: "completed"; order_group_id: string | null }
  | { outcome: "already_completed"; order_group_id: string | null }
  | { outcome: "duplicate_capture"; reason: string }
  | { outcome: "amount_mismatch"; reason: string }
  | { outcome: "not_captured"; status: string }
  | { outcome: "not_upi_payment" }
  | { outcome: "checkout_not_found" }
  | { outcome: "completion_failed"; error: string }

export type CompleteUpiCartInput = {
  cartId: string
  paymentId: string
  source: "webhook" | "reconciler" | "admin"
}

type MedusaPayment = { id: string; data?: Record<string, unknown> | null }

async function findSessionPayment(
  container: MedusaContainer,
  paymentSessionId: string
): Promise<MedusaPayment | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "payment",
    fields: ["id", "data"],
    filters: { payment_session_id: paymentSessionId },
  })
  return (data[0] as unknown as MedusaPayment) ?? null
}

/**
 * The only code path that turns a UPI intent cart into an order. Used by the
 * webhook, the reconciler job and the admin retry.
 *
 * - Fetches the payment from Razorpay with the store's secret key; nothing from
 *   the caller's payload is trusted.
 * - Holds the cart's lock, so repeated and concurrent deliveries place at most
 *   one order.
 * - Checks order, amount, currency, store and payment session before ordering.
 *
 * Throws only for infrastructure problems (Razorpay or database unreachable,
 * cart busy); every other result is returned as an outcome.
 */
export async function completeUpiCart(
  container: MedusaContainer,
  { cartId, paymentId, source }: CompleteUpiCartInput
): Promise<CompleteUpiCartOutcome> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const tag = `[upi-complete][${source}][${paymentId}]`

  return withUpiCartLock<CompleteUpiCartOutcome>(
    container,
    cartId,
    async () => {
      const row = await getCheckout(container, { cart_id: cartId })
      if (!row) {
        return { outcome: "checkout_not_found" }
      }

      const account = await findStoreRazorpayAccount(
        container,
        row.seller_id,
        row.key_id
      )
      if (!account) {
        throw new Error(
          `No Razorpay account for store ${row.seller_id} to verify ${paymentId}`
        )
      }
      const payment = await fetchPayment(account, paymentId)

      // e.g. a Standard Checkout card payment on the same Razorpay order.
      if (!isUpiFlowPayment(payment)) {
        return { outcome: "not_upi_payment" }
      }
      if (payment.status !== "captured") {
        return { outcome: "not_captured", status: payment.status }
      }

      if (row.status === UpiCheckoutStatus.COMPLETED) {
        if (row.captured_payment_id === payment.id) {
          return {
            outcome: "already_completed",
            order_group_id: row.order_group_id,
          }
        }
        const reason = `Second captured payment ${payment.id} on order ${row.razorpay_order_id}; the cart was completed with ${row.captured_payment_id}`
        await setAttemptStatus(
          container,
          row,
          payment.id,
          UpiAttemptStatus.REFUND_REQUIRED
        )
        logger.error(`${tag} REFUND REQUIRED: ${reason}`)
        return { outcome: "duplicate_capture", reason }
      }

      const cart = await loadUpiCart(container, cartId)

      const problems: string[] = []
      if (payment.order_id !== row.razorpay_order_id) {
        problems.push(
          `order ${payment.order_id} is not ${row.razorpay_order_id}`
        )
      }
      if (Number(payment.amount) !== Number(row.amount)) {
        problems.push(`paid ${payment.amount}, expected ${row.amount}`)
      }
      if (payment.currency?.toUpperCase() !== row.currency_code.toUpperCase()) {
        problems.push(
          `currency ${payment.currency} is not ${row.currency_code}`
        )
      }
      if (!cart) {
        problems.push(`cart ${cartId} not found`)
      }

      // Already ordered: ours if an earlier run stopped before recording it.
      if (cart?.completed_at) {
        return recordExistingOrder(cart, row, problems)
      }

      if (cart) {
        if (toPaise(cart.total) !== Number(row.amount)) {
          problems.push(
            `cart total ${toPaise(cart.total)} is not ${row.amount}`
          )
        }
        const sellerIds = await getCartSellerIds(container, cartId)
        if (sellerIds.length !== 1 || sellerIds[0] !== row.seller_id) {
          problems.push(`cart no longer belongs to store ${row.seller_id}`)
        }
        // Completion authorizes the cart's pending session, so it must be the
        // one that was paid (not e.g. COD chosen after a UPI cancel).
        const pending = pendingSessions(cart)
        if (pending.length !== 1 || pending[0].id !== row.payment_session_id) {
          problems.push(
            `payment session ${row.payment_session_id} is no longer the cart's`
          )
        }
      }
      if (problems.length) {
        return refuse(row, "amount_mismatch", problems.join("; "))
      }

      const error = await runSplitCompletion(container, cartId)
      if (error) {
        return fail(row, error)
      }
      const completed = await loadUpiCart(container, cartId)
      if (!completed?.completed_at) {
        return fail(row, "Completion ran but the cart has no order")
      }
      return finalize(row, completed)
    }
  )

  async function recordExistingOrder(
    cart: UpiCart,
    row: UpiCheckoutDTO,
    problems: string[]
  ): Promise<CompleteUpiCartOutcome> {
    const recorded = await findSessionPayment(
      container,
      row.payment_session_id
    )
    const otherwisePaid = (cart.payment_collection?.payments ?? []).some(
      (p) => !!p && p.payment_session_id !== row.payment_session_id
    )
    const ours = recorded
      ? recorded.data?.razorpay_payment_id === paymentId
      : !otherwisePaid

    if (!ours || problems.length) {
      return refuse(
        row,
        "duplicate_capture",
        [
          `cart ${row.cart_id} already has an order not paid by ${paymentId}`,
          ...problems,
        ].join("; ")
      )
    }
    if (!recorded) {
      logger.warn(
        `${tag} order for cart ${row.cart_id} has no payment record; adding it`
      )
      try {
        await recordMissingPayment(container, row.payment_session_id)
      } catch (error) {
        return fail(row, (error as Error).message)
      }
    }
    return finalize(row, cart)
  }

  async function finalize(
    row: UpiCheckoutDTO,
    cart: UpiCart
  ): Promise<CompleteUpiCartOutcome> {
    const orderGroupId = await findOrderGroupId(
      container,
      row.cart_id,
      cart.customer_id
    )
    await updateCheckout(container, row.id, {
      status: UpiCheckoutStatus.COMPLETED,
      captured_payment_id: paymentId,
      order_group_id: orderGroupId,
      last_error: null,
    })
    await setAttemptStatus(
      container,
      row,
      paymentId,
      UpiAttemptStatus.CAPTURED
    )
    logger.info(
      `${tag} cart ${row.cart_id} ordered (group ${orderGroupId ?? "-"})`
    )
    return { outcome: "completed", order_group_id: orderGroupId }
  }

  /** Paid, but it can never become an order: a person has to refund it. */
  async function refuse(
    row: UpiCheckoutDTO,
    outcome: "amount_mismatch" | "duplicate_capture",
    reason: string
  ): Promise<CompleteUpiCartOutcome> {
    await setAttemptStatus(
      container,
      row,
      paymentId,
      UpiAttemptStatus.REFUND_REQUIRED
    )
    await updateCheckout(container, row.id, {
      status: UpiCheckoutStatus.AMOUNT_MISMATCH,
      last_error: reason,
    })
    logger.error(`${tag} REFUND REQUIRED: ${reason}`)
    return { outcome, reason }
  }

  async function fail(
    row: UpiCheckoutDTO,
    message: string
  ): Promise<CompleteUpiCartOutcome> {
    const attempts = row.completion_attempts + 1
    await updateCheckout(container, row.id, {
      status: UpiCheckoutStatus.COMPLETION_FAILED,
      completion_attempts: attempts,
      last_error: message.slice(0, 2000),
    })
    await setAttemptStatus(
      container,
      row,
      paymentId,
      UpiAttemptStatus.CAPTURED
    )
    const log = `${tag} completion failed (attempt ${attempts}/${MAX_COMPLETION_ATTEMPTS}): ${message}`
    if (attempts >= MAX_COMPLETION_ATTEMPTS) {
      logger.error(`${log}. GIVING UP: retry from admin or refund the payment`)
    } else {
      logger.warn(log)
    }
    return { outcome: "completion_failed", error: message }
  }
}
