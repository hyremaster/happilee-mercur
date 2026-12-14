import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { UpiCheckoutDTO, UpiCheckoutStatus } from "@mercurjs/types"

import { expireIfStale, isStale } from "./checkout"
import { completeUpiCart, CompleteUpiCartOutcome } from "./complete-upi-cart"
import { UpiCartBusyError, UpiError } from "./errors"
import { findStoreRazorpayAccount } from "./gateway"
import {
  fetchOrderPayments,
  isUpiFlowPayment,
  RazorpayPayment,
} from "./razorpay-client"
import {
  getCheckout,
  getUpiService,
  MAX_COMPLETION_ATTEMPTS,
  updateCheckout,
} from "./store"

/** Give the webhook this long before stepping in. */
const MIN_AGE_MS = 3 * 60 * 1000
/** A link opened before cancel or expiry can still be paid for a while. */
const LATE_CAPTURE_WINDOW_MS = 30 * 60 * 1000
const BATCH_SIZE = 50

async function orderPayments(
  container: MedusaContainer,
  row: UpiCheckoutDTO
): Promise<RazorpayPayment[]> {
  const account = await findStoreRazorpayAccount(
    container,
    row.seller_id,
    row.key_id
  )
  if (!account) {
    throw new Error(`no Razorpay account for store ${row.seller_id}`)
  }
  return fetchOrderPayments(account, row.razorpay_order_id)
}

const capturedUpi = (payments: RazorpayPayment[]) =>
  payments.find((p) => p.status === "captured" && isUpiFlowPayment(p))

async function dueCheckouts(
  container: MedusaContainer
): Promise<UpiCheckoutDTO[]> {
  const service = getUpiService(container)
  const config = {
    take: BATCH_SIZE,
    order: { last_reconciled_at: "ASC" as const },
  }
  const open = await service.listUpiCheckouts(
    {
      status: [
        UpiCheckoutStatus.ACTIVE,
        UpiCheckoutStatus.COMPLETION_FAILED,
      ],
      completion_attempts: { $lt: MAX_COMPLETION_ATTEMPTS },
      last_intent_at: { $lt: new Date(Date.now() - MIN_AGE_MS) },
    },
    config
  )
  const released = await service.listUpiCheckouts(
    {
      status: [UpiCheckoutStatus.CANCELLED, UpiCheckoutStatus.EXPIRED],
      last_intent_at: {
        $gt: new Date(Date.now() - LATE_CAPTURE_WINDOW_MS),
      },
    },
    config
  )
  return [...open, ...released] as unknown as UpiCheckoutDTO[]
}

/** Safety net for late or lost webhooks. */
export async function reconcileUpiPayments(
  container: MedusaContainer
): Promise<void> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  for (const row of await dueCheckouts(container)) {
    const tag = `[upi-reconcile][${row.cart_id}]`
    try {
      await updateCheckout(container, row.id, {
        last_reconciled_at: new Date(),
      })
      const payments = await orderPayments(container, row)
      const captured = capturedUpi(payments)
      if (captured) {
        const result = await completeUpiCart(container, {
          cartId: row.cart_id,
          paymentId: captured.id,
          source: "reconciler",
        })
        logger.info(`${tag} ${captured.id}: ${result.outcome}`)
        continue
      }
      if (
        payments.some(
          (p) => p.status === "authorized" && isUpiFlowPayment(p)
        )
      ) {
        logger.warn(
          `${tag} payment is authorized but not captured: check auto-capture on the store's Razorpay account`
        )
        continue
      }
      if (
        row.status === UpiCheckoutStatus.ACTIVE &&
        isStale(row) &&
        (await expireIfStale(container, row.cart_id))
      ) {
        logger.info(`${tag} expired (nothing paid)`)
      }
    } catch (error) {
      if (error instanceof UpiCartBusyError) {
        continue
      }
      logger.warn(`${tag} ${(error as Error).message}`)
    }
  }
}

/** Admin retry: complete from whatever Razorpay shows as captured. */
export async function retryUpiCheckout(
  container: MedusaContainer,
  cartId: string
): Promise<CompleteUpiCartOutcome> {
  const row = await getCheckout(container, { cart_id: cartId })
  if (!row) {
    throw new UpiError(
      404,
      "UPI_CHECKOUT_NOT_FOUND",
      "No UPI checkout for this cart."
    )
  }
  if (row.status === UpiCheckoutStatus.COMPLETED) {
    return {
      outcome: "already_completed",
      order_group_id: row.order_group_id,
    }
  }
  const captured = capturedUpi(await orderPayments(container, row))
  if (!captured) {
    throw new UpiError(
      409,
      "NO_CAPTURED_PAYMENT",
      "Razorpay shows no captured UPI payment for this cart."
    )
  }
  return completeUpiCart(container, {
    cartId,
    paymentId: captured.id,
    source: "admin",
  })
}
