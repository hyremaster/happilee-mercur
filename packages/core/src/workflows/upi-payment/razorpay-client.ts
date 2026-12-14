import crypto from "crypto"

import { UpiProvider } from "@mercurjs/types"

/**
 * Server-only Razorpay calls for the S2S UPI intent flow. Keys are per store,
 * so every call takes the account to use.
 */

const RAZORPAY_API = "https://api.razorpay.com/v1"
const REQUEST_TIMEOUT_MS = 15_000

/** Tags UPI-intent payments, so Standard Checkout payments are never touched. */
export const UPI_FLOW_NOTE = "s2s_upi"

export type RazorpayKeys = { key_id: string; key_secret: string }

export type RazorpayPayment = {
  id: string
  amount: number
  currency: string
  status: string
  order_id: string | null
  notes?: Record<string, string> | unknown[]
  error_code?: string | null
  error_description?: string | null
}

export type RazorpayOrder = {
  id: string
  amount: number
  currency: string
  status: string
}

export class RazorpayError extends Error {
  constructor(
    public status: number | undefined,
    public code: string | undefined,
    message: string
  ) {
    super(message)
    this.name = "RazorpayError"
  }
}

async function request<T>(
  keys: RazorpayKeys,
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const auth = Buffer.from(`${keys.key_id}:${keys.key_secret}`).toString(
    "base64"
  )
  let response: Response
  try {
    response = await fetch(`${RAZORPAY_API}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    throw new RazorpayError(undefined, "UNREACHABLE", (error as Error).message)
  }

  const json = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; description?: string } })
    | null

  if (!response.ok || !json) {
    throw new RazorpayError(
      response.status,
      json?.error?.code,
      json?.error?.description ?? `Razorpay request failed (${response.status})`
    )
  }
  return json
}

export type CreateUpiIntentInput = {
  amount: number
  currency: string
  order_id: string
  email: string
  contact: string
  ip: string
  referer: string
  user_agent: string
  notes: Record<string, string>
}

export async function createUpiIntentPayment(
  keys: RazorpayKeys,
  input: CreateUpiIntentInput
): Promise<{ razorpay_payment_id: string; link: string }> {
  const response = await request<{
    razorpay_payment_id?: string
    link?: string
  }>(keys, "/payments/create/upi", {
    ...input,
    method: "upi",
    upi: { flow: "intent" },
  })

  if (!response.razorpay_payment_id || !response.link) {
    throw new RazorpayError(
      undefined,
      "UPI_INTENT_LINK_MISSING",
      "Razorpay did not return a UPI intent link"
    )
  }
  return {
    razorpay_payment_id: response.razorpay_payment_id,
    link: response.link,
  }
}

export function fetchPayment(keys: RazorpayKeys, paymentId: string) {
  return request<RazorpayPayment>(
    keys,
    `/payments/${encodeURIComponent(paymentId)}`
  )
}

export function fetchOrder(keys: RazorpayKeys, orderId: string) {
  return request<RazorpayOrder>(keys, `/orders/${encodeURIComponent(orderId)}`)
}

export async function fetchOrderPayments(
  keys: RazorpayKeys,
  orderId: string
): Promise<RazorpayPayment[]> {
  const response = await request<{ items?: RazorpayPayment[] }>(
    keys,
    `/orders/${encodeURIComponent(orderId)}/payments`
  )
  return response.items ?? []
}

/** A payment that is (or is about to be) money taken from the customer. */
export function findLivePayment(payments: RazorpayPayment[]) {
  return payments.find(
    (p) => p.status === "captured" || p.status === "authorized"
  )
}

export function isUpiFlowPayment(
  payment: { notes?: unknown } | null | undefined
): boolean {
  const notes = payment?.notes as Record<string, unknown> | undefined
  return !!notes && !Array.isArray(notes) && notes.flow === UPI_FLOW_NOTE
}

export function verifyWebhookSignature(
  rawBody: Buffer | string,
  signature: string,
  secret: string
): boolean {
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex")
  const a = Buffer.from(expected, "utf8")
  const b = Buffer.from(signature, "utf8")
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

const ANDROID_PACKAGES: Record<UpiProvider, string> = {
  google_pay: "com.google.android.apps.nbu.paisa.user",
  phonepe: "com.phonepe.app",
  paytm: "net.one97.paytm",
  cred: "com.dreamplug.androidapp",
  bhim: "in.org.npci.upiapp",
}

/**
 * Razorpay's `upi://` link as an Android intent aimed at one app. The link is
 * otherwise unchanged and no browser fallback URL is added.
 */
export function toAndroidIntentUrl(
  link: string,
  provider?: UpiProvider | null
): string | null {
  const pkg = provider ? ANDROID_PACKAGES[provider] : undefined
  if (!pkg || !link.startsWith("upi://")) {
    return null
  }
  return `intent://${link.slice("upi://".length)}#Intent;scheme=upi;package=${pkg};end`
}
