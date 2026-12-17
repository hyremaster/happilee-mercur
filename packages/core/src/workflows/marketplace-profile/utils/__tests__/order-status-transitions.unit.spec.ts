import { describe, expect, it } from "bun:test"

import { DEFAULT_STORE_ORDER_STATUSES } from "@mercurjs/types"

import { assertTransitionAllowed, getAllowedNextStatuses, getStatusPath } from "../order-status-transitions"

const all = DEFAULT_STORE_ORDER_STATUSES.filter((s) => s.is_active)

describe("store order status transitions", () => {
  it("skips ready for pickup on delivery orders and out for delivery on pickups", () => {
    expect(getStatusPath(all, "delivery").map((s) => s.status)).toEqual([
      "order_placed",
      "confirmed",
      "preparing",
      "out_for_delivery",
      "delivered",
    ])
    expect(getStatusPath(all, "pickup").map((s) => s.status)).toEqual([
      "order_placed",
      "confirmed",
      "preparing",
      "ready_for_pickup",
      "delivered",
    ])
    expect(getAllowedNextStatuses(all, "preparing", "delivery")).toEqual(["out_for_delivery", "cancelled"])
    expect(getAllowedNextStatuses(all, "preparing", "pickup")).toEqual(["ready_for_pickup", "cancelled"])
  })

  it("keeps the full sequence when the method is unknown", () => {
    expect(getAllowedNextStatuses(all, "preparing", null)).toEqual(["ready_for_pickup", "cancelled"])
  })

  it("moves an order on from a status that doesn't apply to it", () => {
    // An older delivery order already marked ready for pickup goes out next.
    expect(getAllowedNextStatuses(all, "ready_for_pickup", "delivery")).toEqual(["out_for_delivery", "cancelled"])
  })

  it("follows the store's switched-on statuses", () => {
    const lean = all.filter((s) => s.status !== "confirmed" && s.status !== "preparing")
    expect(getAllowedNextStatuses(lean, "order_placed", "delivery")).toEqual(["out_for_delivery", "cancelled"])
    expect(() => assertTransitionAllowed(lean, "order_placed", "ready_for_pickup", "delivery")).toThrow()
  })

  it("allows nothing after delivered or cancelled", () => {
    expect(getAllowedNextStatuses(all, "delivered", "delivery")).toEqual([])
    expect(getAllowedNextStatuses(all, "cancelled", "pickup")).toEqual([])
  })
})
