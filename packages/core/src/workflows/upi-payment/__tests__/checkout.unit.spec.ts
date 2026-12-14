import { beforeEach, describe, expect, it } from "bun:test"

import { buildWorld, deps, resetDeps } from "./fixtures"

const { cancelUpiIntent, expireIfStale, getUpiIntentStatus } = await import(
  "../checkout"
)
const { reconcileUpiPayments } = await import("../reconcile")

const minutesAgo = (n: number) => new Date(Date.now() - n * 60 * 1000)

describe("UPI checkout status, cancel and reconcile", () => {
  beforeEach(resetDeps)

  it("reports without completing anything", async () => {
    const world = buildWorld()
    await world.freeze()
    world.capture()

    const status = await getUpiIntentStatus(world.container, "cart_1", "cus_1")

    expect(status.status).toBe("pending")
    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("releases the cart on cancel", async () => {
    const world = buildWorld()
    await world.freeze()

    await cancelUpiIntent(world.container, "cart_1", "cus_1")

    expect(world.checkouts.rows[0].status).toBe("cancelled")
  })

  it("will not cancel once money is taken", async () => {
    const world = buildWorld()
    await world.freeze()
    world.capture()

    await expect(
      cancelUpiIntent(world.container, "cart_1", "cus_1")
    ).rejects.toMatchObject({ code: "PAYMENT_IN_PROGRESS" })
    expect(world.checkouts.rows[0].status).toBe("active")
  })

  it("expires only an idle checkout with nothing paid", async () => {
    const world = buildWorld()
    await world.freeze()

    expect(await expireIfStale(world.container, "cart_1")).toBe(false)

    world.checkouts.rows[0].last_intent_at = minutesAgo(16)
    expect(await expireIfStale(world.container, "cart_1")).toBe(true)
    expect(world.checkouts.rows[0].status).toBe("expired")
  })

  it("completes a payment whose webhook never came", async () => {
    const world = buildWorld()
    await world.freeze({ last_intent_at: minutesAgo(4) })
    world.capture()
    world.completionSucceeds()

    await reconcileUpiPayments(world.container)

    expect(world.checkouts.rows[0].status).toBe("completed")
  })

  it("completes a link paid just after it was cancelled", async () => {
    const world = buildWorld()
    await world.freeze({ status: "cancelled", last_intent_at: minutesAgo(2) })
    world.capture()
    world.completionSucceeds()

    await reconcileUpiPayments(world.container)

    expect(world.checkouts.rows[0].status).toBe("completed")
  })

  it("leaves a fresh checkout to the webhook", async () => {
    const world = buildWorld()
    await world.freeze()
    world.capture()

    await reconcileUpiPayments(world.container)

    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })

  it("gives up after five failed completions", async () => {
    const world = buildWorld()
    await world.freeze({
      status: "completion_failed",
      completion_attempts: 5,
      last_intent_at: minutesAgo(10),
    })
    world.capture()

    await reconcileUpiPayments(world.container)

    expect(deps.runSplitCompletion).not.toHaveBeenCalled()
  })
})
