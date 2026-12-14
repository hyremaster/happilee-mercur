import { randomUUID } from "crypto"

import { ILockingModule, MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  MercurModules,
  UpiAttemptStatus,
  UpiCheckoutDTO,
  UpiCheckoutStatus,
  UpiPaymentAttemptDTO,
} from "@mercurjs/types"

import type UpiPaymentModuleService from "../../modules/upi-payment/service"
import { UpiCartBusyError, UpiError } from "./errors"

/** Longer than a cart completion takes; frees the cart if a process dies. */
const LOCK_EXPIRY_SECONDS = 180

export const MAX_COMPLETION_ATTEMPTS = 5

/** Statuses in which a payment is being dealt with: no new intent or cancel. */
const PROCESSING_STATUSES: UpiCheckoutStatus[] = [
  UpiCheckoutStatus.COMPLETED,
  UpiCheckoutStatus.COMPLETION_FAILED,
  UpiCheckoutStatus.AMOUNT_MISMATCH,
]

export function getUpiService(
  container: MedusaContainer
): UpiPaymentModuleService {
  return container.resolve<UpiPaymentModuleService>(MercurModules.UPI_PAYMENT)
}

/**
 * Serialises everything that changes a cart's UPI checkout, across server
 * instances. Fails at once when held, so callers answer "retry".
 */
export async function withUpiCartLock<T>(
  container: MedusaContainer,
  cartId: string,
  fn: () => Promise<T>
): Promise<T> {
  const locking = container.resolve<ILockingModule>(Modules.LOCKING)
  const key = `upi-checkout:${cartId}`
  const ownerId = randomUUID()
  try {
    await locking.acquire(key, { ownerId, expire: LOCK_EXPIRY_SECONDS })
  } catch {
    throw new UpiCartBusyError()
  }
  try {
    return await fn()
  } finally {
    await locking.release(key, { ownerId })
  }
}

export async function getCheckout(
  container: MedusaContainer,
  filters: { cart_id: string } | { razorpay_order_id: string }
): Promise<UpiCheckoutDTO | null> {
  const [row] = await getUpiService(container).listUpiCheckouts(filters)
  return (row as unknown as UpiCheckoutDTO) ?? null
}

export async function updateCheckout(
  container: MedusaContainer,
  id: string,
  patch: Partial<Omit<UpiCheckoutDTO, "id" | "created_at" | "updated_at">>
): Promise<void> {
  await getUpiService(container).updateUpiCheckouts({
    id,
    ...patch,
  } as unknown as Parameters<
    UpiPaymentModuleService["updateUpiCheckouts"]
  >[0])
}

export async function listAttempts(
  container: MedusaContainer,
  checkoutId: string
): Promise<UpiPaymentAttemptDTO[]> {
  const rows = await getUpiService(container).listUpiPaymentAttempts(
    { checkout_id: checkoutId },
    { order: { created_at: "DESC" } }
  )
  return rows as unknown as UpiPaymentAttemptDTO[]
}

export function assertNotProcessing(row: UpiCheckoutDTO | null): void {
  if (row && PROCESSING_STATUSES.includes(row.status)) {
    throw new UpiError(
      409,
      "UPI_PAYMENT_PROCESSING",
      "A UPI payment for this cart is already being processed."
    )
  }
}

/**
 * Records what happened to a payment. A captured or refund-required attempt is
 * never moved back to failed by a late or out-of-order event.
 */
export async function setAttemptStatus(
  container: MedusaContainer,
  checkout: UpiCheckoutDTO,
  paymentId: string,
  status: UpiAttemptStatus,
  error?: { code?: string | null; description?: string | null }
): Promise<void> {
  const service = getUpiService(container)
  const [existing] = (await service.listUpiPaymentAttempts({
    razorpay_payment_id: paymentId,
  })) as unknown as UpiPaymentAttemptDTO[]

  const details = {
    status,
    ...(error?.code ? { error_code: error.code } : {}),
    ...(error?.description ? { error_description: error.description } : {}),
  }

  if (!existing) {
    await service.createUpiPaymentAttempts({
      checkout_id: checkout.id,
      customer_id: checkout.customer_id,
      razorpay_payment_id: paymentId,
      ...details,
    })
    return
  }

  const settled =
    existing.status === UpiAttemptStatus.CAPTURED ||
    existing.status === UpiAttemptStatus.REFUND_REQUIRED
  if (status === UpiAttemptStatus.FAILED && settled) {
    return
  }
  await service.updateUpiPaymentAttempts({ id: existing.id, ...details })
}
