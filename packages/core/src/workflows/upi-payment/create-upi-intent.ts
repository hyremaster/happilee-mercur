import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  StoreUpiIntentResponse,
  UpiAttemptStatus,
  UpiCheckoutDTO,
  UpiCheckoutStatus,
  UpiPaymentAttemptDTO,
  UpiProvider,
} from "@mercurjs/types"

import { getCartSellerIds } from "../cart/utils/payment-session-seller"
import {
  canUseCart,
  loadUpiCart,
  pendingSessions,
  RAZORPAY_PROVIDER_ID,
  toPaise,
  UpiCart,
} from "./cart"
import { UpiError } from "./errors"
import { findStoreRazorpayAccount, StoreRazorpayAccount } from "./gateway"
import { assertCartReadyForOrder, refreshActiveSlotHold } from "./medusa-deps"
import {
  createUpiIntentPayment,
  fetchOrder,
  fetchOrderPayments,
  findLivePayment,
  RazorpayError,
  toAndroidIntentUrl,
  UPI_FLOW_NOTE,
} from "./razorpay-client"
import {
  assertNotProcessing,
  getCheckout,
  getUpiService,
  listAttempts,
  updateCheckout,
  withUpiCartLock,
} from "./store"

/** A second tap within this window gets the same link back. */
export const INTENT_REUSE_WINDOW_MS = 2 * 60 * 1000
/** Razorpay's default UPI intent expiry. */
const UPI_LINK_TTL_MS = 5 * 60 * 1000

export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
export const RATE_LIMIT_MAX_INTENTS = 5

export type CreateUpiIntentInput = {
  cartId: string
  customerId: string
  provider?: UpiProvider
  /** From the trusted proxy (req.ip), never a client header. */
  ip: string
  userAgent: string
}

type Checked = {
  cart: UpiCart
  sellerId: string
  account: StoreRazorpayAccount
  sessionId: string
  razorpayOrderId: string
  amount: number
  currency: string
  email: string
  contact: string
}

function referer(): string {
  return (
    process.env.RAZORPAY_UPI_REFERER ||
    process.env.BACKEND_PUBLIC_URL ||
    "https://localhost"
  )
}

function contactFrom(cart: UpiCart): string | null {
  const phone = (
    cart.customer?.phone ||
    cart.shipping_address?.phone ||
    ""
  ).trim()
  return phone.replace(/\D/g, "").length >= 10 ? phone : null
}

async function checkCart(
  container: MedusaContainer,
  { cartId, customerId }: CreateUpiIntentInput
): Promise<Checked> {
  const cart = await loadUpiCart(container, cartId)
  if (!cart) {
    throw new UpiError(404, "CART_NOT_FOUND", "Cart not found.")
  }
  const checkout = await getCheckout(container, { cart_id: cartId })
  if (!canUseCart(cart, customerId, checkout?.customer_id)) {
    throw new UpiError(403, "FORBIDDEN", "This cart is not yours.")
  }
  if (cart.completed_at) {
    throw new UpiError(
      409,
      "CART_ALREADY_COMPLETED",
      "An order has already been placed for this cart."
    )
  }
  assertNotProcessing(checkout)

  const sellerIds = await getCartSellerIds(container, cartId)
  if (sellerIds.length !== 1) {
    throw new UpiError(
      400,
      "SINGLE_STORE_REQUIRED",
      "UPI payment needs a cart with items from one store."
    )
  }
  const sellerId = sellerIds[0]

  const account = await findStoreRazorpayAccount(container, sellerId)
  if (!account?.upi_intent_enabled) {
    throw new UpiError(
      400,
      "UPI_NOT_ENABLED",
      "UPI app payment is not available for this store."
    )
  }

  const session = pendingSessions(cart).find(
    (s) => s.provider_id === RAZORPAY_PROVIDER_ID && !!s.data?.order_id
  )
  if (!session?.data?.order_id || session.data.seller_id !== sellerId) {
    throw new UpiError(
      400,
      "PAYMENT_SESSION_REQUIRED",
      "Create a Razorpay payment session for this cart first."
    )
  }

  const amount = toPaise(cart.total)
  const currency = cart.currency_code.toUpperCase()
  if (
    session.data.key_id !== account.key_id ||
    Number(session.data.amount) !== amount ||
    String(session.data.currency ?? "").toUpperCase() !== currency
  ) {
    throw new UpiError(
      409,
      "CART_CHANGED",
      "The cart changed after the payment session was created. Create a new payment session."
    )
  }

  const email = cart.email || cart.customer?.email
  if (!email) {
    throw new UpiError(400, "EMAIL_REQUIRED", "Add an email to pay by UPI.")
  }
  const contact = contactFrom(cart)
  if (!contact) {
    throw new UpiError(
      400,
      "CONTACT_REQUIRED",
      "Add a phone number to pay by UPI."
    )
  }

  return {
    cart,
    sellerId,
    account,
    sessionId: session.id,
    razorpayOrderId: session.data.order_id,
    amount,
    currency,
    email,
    contact,
  }
}

async function assertUnderRateLimit(
  container: MedusaContainer,
  customerId: string
) {
  const recent = await getUpiService(container).listUpiPaymentAttempts(
    {
      customer_id: customerId,
      created_at: { $gt: new Date(Date.now() - RATE_LIMIT_WINDOW_MS) },
    },
    { take: RATE_LIMIT_MAX_INTENTS }
  )
  if (recent.length >= RATE_LIMIT_MAX_INTENTS) {
    throw new UpiError(
      429,
      "TOO_MANY_REQUESTS",
      "Too many payment attempts. Please wait a few minutes."
    )
  }
}

function response(
  input: CreateUpiIntentInput,
  razorpayOrderId: string,
  paymentId: string,
  link: string,
  createdAt: Date | string
): StoreUpiIntentResponse {
  return {
    status: "created",
    cart_id: input.cartId,
    razorpay_order_id: razorpayOrderId,
    payment_id: paymentId,
    intent_url: link,
    android_intent_url: toAndroidIntentUrl(link, input.provider),
    expires_at: new Date(
      new Date(createdAt).getTime() + UPI_LINK_TTL_MS
    ).toISOString(),
  }
}

/**
 * Start a UPI intent payment on the cart's existing Razorpay order. Freezes the
 * cart first (the checkout row is saved before Razorpay is called, so a webhook
 * can always find it). Never creates an order.
 */
export async function createUpiIntent(
  container: MedusaContainer,
  input: CreateUpiIntentInput
): Promise<StoreUpiIntentResponse> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const checked = await checkCart(container, input)

  // Money is taken before the order is created, so everything that could refuse
  // the order is checked now.
  await assertCartReadyForOrder(container, input.cartId)
  await refreshActiveSlotHold(container, input.cartId)

  return withUpiCartLock(container, input.cartId, async () => {
    const existing = await getCheckout(container, { cart_id: input.cartId })
    assertNotProcessing(existing)

    const wasActive =
      existing?.status === UpiCheckoutStatus.ACTIVE &&
      existing.razorpay_order_id === checked.razorpayOrderId

    // The session changed under a frozen cart: only move on if the old order
    // has not been paid.
    if (existing?.status === UpiCheckoutStatus.ACTIVE && !wasActive) {
      const oldAccount = await findStoreRazorpayAccount(
        container,
        existing.seller_id,
        existing.key_id
      )
      if (
        !oldAccount ||
        findLivePayment(
          await fetchOrderPayments(oldAccount, existing.razorpay_order_id)
        )
      ) {
        throw new UpiError(
          409,
          "PAYMENT_IN_PROGRESS",
          "A payment for this cart is already in progress."
        )
      }
    }

    if (wasActive) {
      const reusable = (await listAttempts(container, existing.id)).find(
        (a) =>
          a.status === UpiAttemptStatus.CREATED &&
          !!a.intent_url &&
          Date.now() - new Date(a.created_at).getTime() <
            INTENT_REUSE_WINDOW_MS
      )
      if (reusable) {
        return response(
          input,
          checked.razorpayOrderId,
          reusable.razorpay_payment_id as string,
          reusable.intent_url as string,
          reusable.created_at
        )
      }
    }

    await assertUnderRateLimit(container, input.customerId)

    const order = await fetchOrder(checked.account, checked.razorpayOrderId)
    if (order.status === "paid") {
      return {
        status: "processing" as const,
        cart_id: input.cartId,
        razorpay_order_id: checked.razorpayOrderId,
      }
    }
    if (Number(order.amount) !== checked.amount) {
      throw new UpiError(
        409,
        "CART_CHANGED",
        "The payment amount does not match the cart. Create a new payment session."
      )
    }

    const service = getUpiService(container)
    const values = {
      seller_id: checked.sellerId,
      payment_session_id: checked.sessionId,
      razorpay_order_id: checked.razorpayOrderId,
      key_id: checked.account.key_id,
      amount: checked.amount,
      currency_code: checked.currency,
      email: checked.email,
      contact: checked.contact,
      status: UpiCheckoutStatus.ACTIVE,
      last_error: null,
      last_intent_at: new Date(),
    }
    let checkout: UpiCheckoutDTO
    if (existing) {
      await updateCheckout(container, existing.id, {
        ...values,
        ...(wasActive ? {} : { completion_attempts: 0 }),
      })
      checkout = { ...existing, ...values }
    } else {
      checkout = (await service.createUpiCheckouts({
        ...values,
        cart_id: input.cartId,
        customer_id: input.customerId,
        last_reconciled_at: new Date(),
      })) as unknown as UpiCheckoutDTO
    }

    const attempt = (await service.createUpiPaymentAttempts({
      checkout_id: checkout.id,
      customer_id: input.customerId,
      provider: input.provider ?? null,
      status: UpiAttemptStatus.INITIATED,
    })) as unknown as UpiPaymentAttemptDTO

    let intent: { razorpay_payment_id: string; link: string }
    try {
      intent = await createUpiIntentPayment(checked.account, {
        amount: checked.amount,
        currency: checked.currency,
        order_id: checked.razorpayOrderId,
        email: checked.email,
        contact: checked.contact,
        ip: input.ip,
        referer: referer(),
        user_agent: input.userAgent,
        notes: {
          flow: UPI_FLOW_NOTE,
          cart_id: input.cartId,
          session_id: checked.sessionId,
          seller_id: checked.sellerId,
        },
      })
    } catch (error) {
      const razorpay = error instanceof RazorpayError ? error : null
      logger.error(
        `[upi-intent] cart ${input.cartId}: Razorpay create failed (${razorpay?.status ?? "-"} ${razorpay?.code ?? "-"}): ${(error as Error).message}`
      )
      await service.updateUpiPaymentAttempts({
        id: attempt.id,
        status: UpiAttemptStatus.FAILED,
        error_code: razorpay?.code ?? null,
        error_description: (error as Error).message,
      })
      // If no link was ever handed out, nothing can be paid: release the cart.
      const linked = (await listAttempts(container, checkout.id)).some(
        (a) => !!a.razorpay_payment_id
      )
      if (!linked) {
        await updateCheckout(container, checkout.id, {
          status: UpiCheckoutStatus.CANCELLED,
        })
      }
      throw new UpiError(
        502,
        "PAYMENT_PROVIDER_ERROR",
        "Could not start the UPI payment. Please try another payment method."
      )
    }

    await service.updateUpiPaymentAttempts({
      id: attempt.id,
      status: UpiAttemptStatus.CREATED,
      razorpay_payment_id: intent.razorpay_payment_id,
      intent_url: intent.link,
    })
    logger.info(
      `[upi-intent] cart ${input.cartId} order ${checked.razorpayOrderId} payment ${intent.razorpay_payment_id}`
    )

    return response(
      input,
      checked.razorpayOrderId,
      intent.razorpay_payment_id,
      intent.link,
      new Date()
    )
  })
}
