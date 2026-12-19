import { describe, expect, it } from "bun:test"

import { locationIdsInBody, scrubOtherBranches } from "../branch-scope"

describe("branch scope", () => {
  it("finds every branch a request body names", () => {
    expect(
      locationIdsInBody({
        create: [{ location_id: "sloc_a" }],
        update: [{ stock_location_id: "sloc_b" }],
        location_ids: ["sloc_c"],
        note: "location_id",
      }).sort()
    ).toEqual(["sloc_a", "sloc_b", "sloc_c"])
    expect(locationIdsInBody(undefined)).toEqual([])
  })

  it("drops other branches' rows from a response, at any depth", () => {
    const body = {
      inventory_item: {
        id: "iitem_1",
        location_levels: [
          { location_id: "sloc_a", stocked_quantity: 3 },
          { location_id: "sloc_b", stocked_quantity: 9 },
        ],
      },
      stock_locations: [{ id: "sloc_a" }, { id: "sloc_b" }],
      created_at: new Date(0),
    }
    const out = scrubOtherBranches(body, ["sloc_a"])
    expect(out.inventory_item.location_levels).toEqual([{ location_id: "sloc_a", stocked_quantity: 3 }])
    expect(out.stock_locations).toEqual([{ id: "sloc_a" }])
    expect(out.created_at).toEqual(new Date(0))
  })
})
