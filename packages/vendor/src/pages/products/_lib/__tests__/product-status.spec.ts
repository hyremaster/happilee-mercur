import { describe, expect, test } from "vitest"

import { describeNotReady, nextProductStatus } from "../product-status"

describe("nextProductStatus", () => {
  test("offers publish on a draft and draft on a published product", () => {
    expect(nextProductStatus("draft")).toBe("published")
    expect(nextProductStatus("published")).toBe("draft")
  })

  test("offers nothing for marketplace approval statuses", () => {
    expect(nextProductStatus("proposed")).toBeNull()
    expect(nextProductStatus("rejected")).toBeNull()
    expect(nextProductStatus(undefined)).toBeNull()
  })
})

describe("describeNotReady", () => {
  const label = (check: string) => check.toUpperCase()

  test("names each product with what it still needs", () => {
    expect(
      describeNotReady(
        [
          { id: "1", title: "A", missing: ["photo", "price"] },
          { id: "2", title: "B", missing: [] },
        ],
        label
      )
    ).toEqual({ names: "A (PHOTO, PRICE), B", more: 0 })
  })

  test("names up to three products and counts the rest", () => {
    const products = ["A", "B", "C", "D", "E"].map((title) => ({
      id: title,
      title,
      missing: ["category" as const],
    }))
    expect(describeNotReady(products, label)).toEqual({
      names: "A (CATEGORY), B (CATEGORY), C (CATEGORY)",
      more: 2,
    })
  })
})
