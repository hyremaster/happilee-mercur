import { beforeEach, describe, expect, it } from "bun:test"

import { buildWorld, deps, resetDeps } from "./fixtures"

const { completeUpiCart } = await import("../complete-upi-cart")

const input = { cartId: "cart_1", paymentId: "pay_1", source: "webhook" } as const

async function paidWorld() {
  const world = buildWorld()
  await world.freeze()
  world.capture()
  world.completionSucceeds()
  return world
}

describe("completeUpiCart", () => {
  beforeEach(resetDeps)

  it("places the order once, however often it is called", async () => {
    const world = await paidWorld()

    const first = await completeUpiCart(world.container, input)
    const second = await completeUpiCart(world.container, input)

    expect(first).toEqual({ outcome: "completed", order_group_id: "og_1" })
    expect(second).toEqual({
      outcome: "already_completed",
      order_group_id: "og_1",
    })
    expect(deps.runSplitCompletion).toHaveBeenCalledTimes(1)
    expect(world.checkouts.rows[0]).toMatchObject({
      status: "completed",
      captured_payment_id: "pay_1",
    })
  })

  it("flags a second captured payment for refund", async () => {
    const world = await paidWorld()
    await completeUpiCart(world.container, input)
    world.capture("pay_2")

    const result = await completeUpiCart(world.container, {
      ...input,
      paymentId: "pay_2",
    })

    expect(result.outcome).toBe("duplicate_capture")
    expect(
      world.attempts.rows.find((a) => a.razorpay_payment_id === "pay_2")?.status
    ).toBe("refund_required")
  })

  it.each([
    ["a different amount", { amount: 100 }],
    ["a different currency", { currency: "USD" }],
    ["a different order", { order_id: "order_rzp_9" }],
  ])("places no order for %s", async (_name, patch) => {
    const world = buildWorld()
    await world.freeze()
    world.capture("pay_1", patch)

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe("amount_mismatch")
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
    expect(world.checkouts.rows[0].status).toBe("amount_mismatch")
  })

  it("places no order when the cart total moved", async () => {
    const world = await paidWorld()
    world.state.cart.total = 300

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe("amount_mismatch")
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("places no order when the cart switched payment session", async () => {
    const world = await paidWorld()
    world.state.cart.payment_collection.payment_sessions[0].id = "payses_cod"

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe("amount_mismatch")
  })

  it("flags a payment on a cart already ordered another way", async () => {
    const world = await paidWorld()
    world.state.cart.completed_at = new Date().toISOString()
    world.state.cart.payment_collection.payments = [
      { payment_session_id: "payses_cod" },
    ]

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe("duplicate_capture")
    expect(deps.recordMissingPayment).not.toHaveBeenCalled()
  })

  it("adds a payment record missing from an interrupted completion", async () => {
    const world = await paidWorld()
    world.state.cart.completed_at = new Date().toISOString()

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe("completed")
    expect(deps.recordMissingPayment).toHaveBeenCalled()
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("counts a failed completion so it can be retried", async () => {
    const world = await paidWorld()
    deps.runSplitCompletion.mockImplementation(async () => "out of stock")

    const result = await completeUpiCart(world.container, input)

    expect(result).toEqual({
      outcome: "completion_failed",
      error: "out of stock",
    })
    expect(world.checkouts.rows[0]).toMatchObject({
      status: "completion_failed",
      completion_attempts: 1,
    })
  })

  it("does not trust a completion that left the cart without an order", async () => {
    const world = await paidWorld()
    deps.runSplitCompletion.mockImplementation(async () => null)

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe("completion_failed")
  })

  it.each([
    ["not yet captured", { status: "authorized" }, "not_captured"],
    ["a card payment", { notes: {} }, "not_upi_payment"],
  ])("leaves a payment that is %s alone", async (_name, patch, outcome) => {
    const world = buildWorld()
    await world.freeze()
    world.capture("pay_1", patch)

    const result = await completeUpiCart(world.container, input)

    expect(result.outcome).toBe(outcome as typeof result.outcome)
    expect(world.checkouts.rows[0].status).toBe("active")
  })
})
