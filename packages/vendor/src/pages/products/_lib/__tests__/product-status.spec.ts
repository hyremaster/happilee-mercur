import { describe, expect, test } from "vitest"

import { listProductNames, nextProductStatus } from "../product-status"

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

describe("listProductNames", () => {
  const products = ["A", "B", "C", "D", "E"].map((title) => ({ id: title, title }))

  test("names up to three products", () => {
    expect(listProductNames(products.slice(0, 3))).toEqual({ names: "A, B, C", more: 0 })
  })

  test("counts the rest", () => {
    expect(listProductNames(products)).toEqual({ names: "A, B, C", more: 2 })
  })
})
