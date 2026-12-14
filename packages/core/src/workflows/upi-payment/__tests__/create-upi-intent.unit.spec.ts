import { beforeEach, describe, expect, it } from "bun:test"

import { buildWorld, deps, resetDeps } from "./fixtures"

const { createUpiIntent } = await import("../create-upi-intent")

const input = {
  cartId: "cart_1",
  customerId: "cus_1",
  ip: "203.0.113.7",
  userAgent: "test-agent",
}

describe("createUpiIntent", () => {
  beforeEach(resetDeps)

  it("freezes the cart and returns the link", async () => {
    const world = buildWorld()

    const result = await createUpiIntent(world.container, {
      ...input,
      provider: "phonepe",
    })

    expect(result.intent_url).toBe("upi://pay?tr=1")
    expect(result.android_intent_url).toContain("package=com.phonepe.app")
    expect(world.checkouts.rows[0]).toMatchObject({
      status: "active",
      amount: 25000,
      seller_id: "sel_1",
    })
    expect(world.razorpay.created[0]).toMatchObject({
      amount: 25000,
      method: "upi",
      upi: { flow: "intent" },
      ip: "203.0.113.7",
      email: "shopper@example.com",
      notes: { flow: "s2s_upi", cart_id: "cart_1", seller_id: "sel_1" },
    })
    expect(deps.assertCartReadyForOrder).toHaveBeenCalled()
    expect(world.locks.size).toBe(0)
  })

  it("returns the same link to a second tap", async () => {
    const world = buildWorld()

    await createUpiIntent(world.container, input)
    const again = await createUpiIntent(world.container, input)

    expect(again.payment_id).toBe("pay_1")
    expect(world.razorpay.created).toHaveLength(1)
  })

  it.each([
    ["another customer's cart", "FORBIDDEN", { customerId: "cus_2" }],
  ])("refuses %s", async (_name, code, patch) => {
    const world = buildWorld()

    await expect(
      createUpiIntent(world.container, { ...input, ...patch })
    ).rejects.toMatchObject({ code })
    expect(world.checkouts.rows).toHaveLength(0)
  })

  it("accepts a guest cart, then keeps other customers off it", async () => {
    const world = buildWorld()
    world.state.cart.customer_id = "cus_guest"
    world.state.cart.customer.has_account = false

    const result = await createUpiIntent(world.container, input)

    expect(result.status).toBe("created")
    await expect(
      createUpiIntent(world.container, { ...input, customerId: "cus_2" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("refuses a store that has not enabled UPI intent", async () => {
    const world = buildWorld()
    world.state.gateway.metadata = {}

    await expect(
      createUpiIntent(world.container, input)
    ).rejects.toMatchObject({ code: "UPI_NOT_ENABLED" })
  })

  it("refuses a session paid into another store's account", async () => {
    const world = buildWorld()
    world.state.cart.payment_collection.payment_sessions[0].data.seller_id =
      "sel_2"

    await expect(
      createUpiIntent(world.container, input)
    ).rejects.toMatchObject({ code: "PAYMENT_SESSION_REQUIRED" })
  })

  it("refuses when the cart total moved since the session", async () => {
    const world = buildWorld()
    world.state.cart.total = 300

    await expect(
      createUpiIntent(world.container, input)
    ).rejects.toMatchObject({ code: "CART_CHANGED" })
  })

  it("takes no money when the order would be refused", async () => {
    const world = buildWorld()
    deps.assertCartReadyForOrder.mockRejectedValue(new Error("undeliverable"))

    await expect(createUpiIntent(world.container, input)).rejects.toThrow(
      "undeliverable"
    )
    expect(world.razorpay.created).toHaveLength(0)
    expect(world.checkouts.rows).toHaveLength(0)
  })

  it("releases the cart and hides Razorpay's message when no link was made", async () => {
    const world = buildWorld()
    world.razorpay.createError = {
      status: 400,
      description: "internal detail",
    }

    const error = await createUpiIntent(world.container, input).catch((e) => e)

    expect(error.code).toBe("PAYMENT_PROVIDER_ERROR")
    expect(error.message).not.toContain("internal detail")
    expect(world.checkouts.rows[0].status).toBe("cancelled")
  })

  it("limits how many intents a customer can start", async () => {
    const world = buildWorld()
    for (let i = 0; i < 5; i++) {
      await world.attempts.create({ customer_id: "cus_1", status: "failed" })
    }

    await expect(
      createUpiIntent(world.container, input)
    ).rejects.toMatchObject({ status: 429 })
    expect(world.checkouts.rows).toHaveLength(0)
  })

  it("does not start another payment once one is being processed", async () => {
    const world = buildWorld()
    await world.freeze({ status: "completion_failed" })

    await expect(
      createUpiIntent(world.container, input)
    ).rejects.toMatchObject({ code: "UPI_PAYMENT_PROCESSING" })
  })
})
