import { describe, expect, it } from "bun:test"

import { keepOperatorUpiSettings } from "../../../api/vendor/store-onboarding/helpers"

const stored = {
  credentials: { key_id: "k", upi_webhook_secret: "operator-secret" },
  metadata: { upi_intent_enabled: true, razorpay_upi_webhook_id: "wh_1" },
}

describe("keepOperatorUpiSettings", () => {
  it("carries the operator's settings over a vendor save", () => {
    const saved = keepOperatorUpiSettings(stored, {
      credentials: { key_id: "k2" },
      metadata: { note: "x" },
    })

    expect(saved.credentials).toEqual({
      key_id: "k2",
      upi_webhook_secret: "operator-secret",
    } as never)
    expect(saved.metadata).toEqual({
      note: "x",
      upi_intent_enabled: true,
      razorpay_upi_webhook_id: "wh_1",
    } as never)
  })

  it("keeps them when the vendor clears metadata", () => {
    const saved = keepOperatorUpiSettings(stored, { metadata: null })

    expect(saved.metadata).toEqual(stored.metadata as never)
    expect(saved.credentials).toBeUndefined()
  })

  it("does not let a vendor switch UPI intent on", () => {
    const saved = keepOperatorUpiSettings(undefined, {
      credentials: { key_id: "k", upi_webhook_secret: "mine" },
      metadata: { upi_intent_enabled: true },
    })

    expect(saved.credentials).toEqual({ key_id: "k" } as never)
    expect(saved.metadata).toEqual({} as never)
  })
})
