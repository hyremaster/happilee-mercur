import crypto from "crypto"

import { describe, expect, it } from "bun:test"

import {
  findLivePayment,
  isUpiFlowPayment,
  RazorpayPayment,
  toAndroidIntentUrl,
  verifyWebhookSignature,
} from "../razorpay-client"

const payment = (status: string) => ({ status }) as RazorpayPayment

describe("razorpay client helpers", () => {
  it("verifies the HMAC over the raw body", () => {
    const body = '{"event":"payment.captured"}'
    const signature = crypto
      .createHmac("sha256", "s3cret")
      .update(body)
      .digest("hex")

    expect(verifyWebhookSignature(body, signature, "s3cret")).toBe(true)
    expect(verifyWebhookSignature(`${body} `, signature, "s3cret")).toBe(false)
    expect(verifyWebhookSignature(body, signature, "other")).toBe(false)
    expect(verifyWebhookSignature(body, "short", "s3cret")).toBe(false)
  })

  it("recognises only payments tagged as the UPI flow", () => {
    expect(isUpiFlowPayment({ notes: { flow: "s2s_upi" } })).toBe(true)
    expect(isUpiFlowPayment({ notes: { flow: "checkout" } })).toBe(false)
    expect(isUpiFlowPayment({ notes: [] })).toBe(false)
    expect(isUpiFlowPayment(undefined)).toBe(false)
  })

  it("treats captured and authorized payments as money taken", () => {
    expect(findLivePayment([payment("failed"), payment("created")])).toBe(
      undefined
    )
    expect(findLivePayment([payment("authorized")])?.status).toBe("authorized")
  })

  it("aims the upi:// link at one Android app", () => {
    expect(toAndroidIntentUrl("upi://pay?pa=x", "google_pay")).toBe(
      "intent://pay?pa=x#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end"
    )
    expect(toAndroidIntentUrl("upi://pay?pa=x")).toBeNull()
    expect(toAndroidIntentUrl("https://example.com", "phonepe")).toBeNull()
  })
})
