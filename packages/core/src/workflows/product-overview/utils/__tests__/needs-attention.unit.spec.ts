import { describe, expect, test } from "bun:test"

import { inView } from "../product-overview"
import type { ProductSummary } from "../product-summary"

const product = (patch: Partial<ProductSummary>): ProductSummary => ({
  id: "p",
  title: "P",
  status: "published",
  is_live: true,
  thumbnail: "x.jpg",
  image_count: 1,
  description_length: 0,
  brand: null,
  categories: [{ id: "c", name: "C" }],
  skus: [],
  variant_count: 1,
  is_synced: true,
  mrp: 10,
  discounted: false,
  available_total: 5,
  any_low: false,
  sold_30d: 0,
  sold_prev_30d: 0,
  revenue_30d: 0,
  missing_attribute_ids: [],
  missing_required: [],
  missing_recommended: ["description", "brand"],
  can_go_live: true,
  updated_at: null,
  ...patch,
})

describe("needs attention", () => {
  test("a live, in-stock product missing only a description or brand doesn't need attention", () => {
    expect(inView(product({}), "attention")).toBe(false)
  })
  test("a product that can't go live yet needs attention", () => {
    expect(inView(product({ is_live: false, can_go_live: false, missing_required: ["photo"] }), "attention")).toBe(true)
  })
  test("a product that can go live but isn't live yet doesn't", () => {
    expect(inView(product({ is_live: false }), "attention")).toBe(false)
  })
  test("a live product out of stock everywhere needs attention", () => {
    expect(inView(product({ available_total: 0, missing_recommended: ["stock"] }), "attention")).toBe(true)
  })
  test("a live product missing something required needs attention", () => {
    expect(inView(product({ missing_required: ["attributes"], can_go_live: false }), "attention")).toBe(true)
  })
})
