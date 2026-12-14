/** Razorpay server-to-server UPI Intent payments. */

/** UPI apps the client can target. Omit to let the OS show its app picker. */
export const UPI_PROVIDERS = [
  "google_pay",
  "phonepe",
  "paytm",
  "cred",
  "bhim",
] as const

export type UpiProvider = (typeof UPI_PROVIDERS)[number]

export enum UpiCheckoutStatus {
  ACTIVE = "active",
  COMPLETED = "completed",
  COMPLETION_FAILED = "completion_failed",
  AMOUNT_MISMATCH = "amount_mismatch",
  CANCELLED = "cancelled",
  EXPIRED = "expired",
}

export enum UpiAttemptStatus {
  INITIATED = "initiated",
  CREATED = "created",
  CAPTURED = "captured",
  FAILED = "failed",
  REFUND_REQUIRED = "refund_required",
}

export type UpiCheckoutDTO = {
  id: string
  cart_id: string
  customer_id: string
  seller_id: string
  payment_session_id: string
  razorpay_order_id: string
  key_id: string
  /** Frozen cart total in paise, equal to the Razorpay order amount. */
  amount: number
  currency_code: string
  email: string
  contact: string
  status: UpiCheckoutStatus
  captured_payment_id: string | null
  order_group_id: string | null
  completion_attempts: number
  last_error: string | null
  last_intent_at: Date | string
  last_reconciled_at: Date | string
  created_at: Date | string
  updated_at: Date | string
}

export type UpiPaymentAttemptDTO = {
  id: string
  checkout_id: string
  customer_id: string
  razorpay_payment_id: string | null
  provider: string | null
  intent_url: string | null
  status: UpiAttemptStatus
  error_code: string | null
  error_description: string | null
  created_at: Date | string
  updated_at: Date | string
}

export type StoreUpiIntentStatus =
  | "not_started"
  | "pending"
  | "processing"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired"

export type StoreUpiIntentResponse = {
  status: "created" | "processing"
  cart_id: string
  razorpay_order_id: string
  payment_id?: string
  /** Razorpay's `upi://` link, unchanged. */
  intent_url?: string
  /** `intent://` form targeting one app; only when `provider` was sent. */
  android_intent_url?: string | null
  expires_at?: string
}

export type StoreUpiIntentStatusResponse = {
  status: StoreUpiIntentStatus
  cart_id: string
  razorpay_order_id: string | null
  order_group_id: string | null
  payment_id: string | null
  reason: "payment_failed" | "contact_support" | null
}
