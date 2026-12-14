import { beforeEach, describe, expect, it } from "bun:test"

import { buildWorld, deps, resetDeps, sign } from "./fixtures"

const { handleUpiWebhook } = await import("../webhook")

const event = (name: string, patch: Record<string, unknown> = {}) => ({
  event: name,
  payload: {
    payment: {
      entity: {
        id: "pay_1",
        order_id: "order_rzp_1",
        notes: { flow: "s2s_upi" },
        ...patch,
      },
    },
  },
})

async function paidWorld() {
  const world = buildWorld()
  await world.freeze()
  world.capture()
  world.completionSucceeds()
  return world
}

describe("handleUpiWebhook", () => {
  beforeEach(resetDeps)

  it("completes the cart on a signed capture", async () => {
    const world = await paidWorld()

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.captured"))
    )

    expect(result).toEqual({ status: 200, outcome: "completed" })
  })

  it("rejects a bad signature and changes nothing", async () => {
    const world = await paidWorld()

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.captured"), "wrong-secret")
    )

    expect(result.status).toBe(400)
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("fails closed without a webhook secret", async () => {
    const world = await paidWorld()
    world.state.gateway.credentials.webhook_secret = ""

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.captured"))
    )

    expect(result).toEqual({ status: 500, outcome: "secret_not_configured" })
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("ignores Standard Checkout payments", async () => {
    const world = await paidWorld()

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.captured", { notes: [] }))
    )

    expect(result).toEqual({ status: 200, outcome: "ignored" })
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("records a failed payment, keeping the checkout open", async () => {
    const world = await paidWorld()

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.failed", { error_code: "BAD_REQUEST_ERROR" }))
    )

    expect(result.status).toBe(200)
    expect(world.attempts.rows[0]).toMatchObject({
      status: "failed",
      error_code: "BAD_REQUEST_ERROR",
    })
    expect(world.checkouts.rows[0].status).toBe("active")
  })

  it("asks for a retry when completion fails", async () => {
    const world = await paidWorld()
    deps.runSplitCompletion.mockImplementation(async () => "boom")

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.captured"))
    )

    expect(result.status).toBe(500)
  })

  it("asks for a retry while the cart is busy", async () => {
    const world = await paidWorld()
    world.locks.set("upi-checkout:cart_1", "someone-else")

    const result = await handleUpiWebhook(
      world.container,
      sign(event("payment.captured"))
    )

    expect(result).toEqual({ status: 503, outcome: "busy" })
  })
})
