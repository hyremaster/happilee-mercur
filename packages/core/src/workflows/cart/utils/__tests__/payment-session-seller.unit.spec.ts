import { describe, expect, it } from "bun:test"

import { isSessionSellerMismatch } from "../payment-session-seller"

const RAZORPAY = "pp_razorpay_razorpay"

describe("isSessionSellerMismatch", () => {
  it("accepts the cart's own store", () => {
    expect(isSessionSellerMismatch(RAZORPAY, "sel_1", ["sel_1"])).toBe(false)
  })

  it("refuses another store's account", () => {
    expect(isSessionSellerMismatch(RAZORPAY, "sel_2", ["sel_1"])).toBe(true)
  })

  it("refuses a missing seller_id", () => {
    expect(isSessionSellerMismatch(RAZORPAY, undefined, ["sel_1"])).toBe(true)
  })

  it("refuses a cart that does not hold exactly one store's items", () => {
    expect(isSessionSellerMismatch(RAZORPAY, "sel_1", [])).toBe(true)
    expect(isSessionSellerMismatch(RAZORPAY, "sel_1", ["sel_1", "sel_2"])).toBe(
      true
    )
  })

  it("leaves other payment providers alone", () => {
    expect(
      isSessionSellerMismatch("pp_system_default", undefined, ["sel_1"])
    ).toBe(false)
  })
})
