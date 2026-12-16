import { describe, expect, it } from "bun:test"

import {
  crossedBoundary,
  discountPct,
  effectivePrice,
  offerToStore,
  planSaleLines,
  salePriceFor,
  saleState,
  validatePricingChanges,
} from "../utils/pricing-math"

const NOW = new Date("2026-12-16T10:00:00.000Z")

describe("sale prices", () => {
  it("works out percent, amount off and set prices, kept between 0 and the MRP", () => {
    expect(salePriceFor(240, { discount_type: "percent", discount_value: 15, round_down: true })).toBe(204)
    expect(salePriceFor(99, { discount_type: "percent", discount_value: 15, round_down: false })).toBe(84.15)
    expect(salePriceFor(99, { discount_type: "percent", discount_value: 15, round_down: true })).toBe(84)
    expect(salePriceFor(180, { discount_type: "amount_off", discount_value: 50, round_down: true })).toBe(130)
    expect(salePriceFor(30, { discount_type: "amount_off", discount_value: 50, round_down: true })).toBe(0)
    expect(salePriceFor(120, { discount_type: "fixed_price", discount_value: 150, round_down: true })).toBe(120)
    expect(salePriceFor(120, { discount_type: "percent", discount_value: 150, round_down: true })).toBe(0)
  })

  it("skips prices that change nothing unless asked", () => {
    const lines = [
      { variant_id: "a", mrp: 240, current_price: 199 },
      { variant_id: "b", mrp: 420, current_price: 420 },
      { variant_id: "c", mrp: null, current_price: null },
    ]
    const rule = { discount_type: "percent" as const, discount_value: 15, round_down: true, include_unchanged: false }
    expect(planSaleLines(lines, rule)).toEqual([
      { variant_id: "a", sale_price: 204, lowers_price: false, will_save: false },
      { variant_id: "b", sale_price: 357, lowers_price: true, will_save: true },
      { variant_id: "c", sale_price: null, lowers_price: false, will_save: false },
    ])
    expect(planSaleLines(lines, { ...rule, include_unchanged: true })[0].will_save).toBe(true)
  })
})

describe("what shoppers pay", () => {
  it("is the lowest price, and says why", () => {
    expect(effectivePrice({ mrp: 30, offer: null, pos: 27, sale: null })).toEqual({ price: 27, source: "pos" })
    expect(effectivePrice({ mrp: 300, offer: 270, pos: 285, sale: null })).toEqual({ price: 270, source: "offer" })
    expect(effectivePrice({ mrp: 420, offer: null, pos: null, sale: 357 })).toEqual({ price: 357, source: "sale" })
    expect(effectivePrice({ mrp: 100, offer: 90, pos: null, sale: 90 })).toEqual({ price: 90, source: "sale" })
    expect(effectivePrice({ mrp: null, offer: null, pos: null, sale: null })).toEqual({ price: null, source: null })
    // A POS or selling price equal to the MRP is no discount, so the MRP is the reason.
    expect(effectivePrice({ mrp: 630, offer: null, pos: 630, sale: null })).toEqual({ price: 630, source: "mrp" })
    expect(effectivePrice({ mrp: null, offer: null, pos: 90, sale: null })).toEqual({ price: 90, source: "pos" })
    expect(discountPct(240, 199)).toBe(17)
    expect(discountPct(240, 240)).toBe(0)
  })

  it("stores no offer equal to the MRP", () => {
    expect(offerToStore(100, 100)).toBeNull()
    expect(offerToStore(90, 100)).toBe(90)
    expect(offerToStore(null, 100)).toBeNull()
  })
})

describe("sale state", () => {
  it("follows status and dates", () => {
    expect(saleState({ status: "draft" }, NOW)).toBe("draft")
    expect(saleState({ status: "active", starts_at: "2026-12-20T00:00:00Z" }, NOW)).toBe("upcoming")
    expect(saleState({ status: "active", ends_at: "2026-12-16T09:00:00Z" }, NOW)).toBe("ended")
    expect(saleState({ status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" }, NOW)).toBe("running")
  })

  it("knows when a sale started or ended between two job runs", () => {
    const from = new Date("2026-12-16T09:50:00Z")
    expect(crossedBoundary({ starts_at: "2026-12-16T09:55:00Z" }, from, NOW)).toBe(true)
    expect(crossedBoundary({ ends_at: "2026-12-16T10:00:00Z" }, from, NOW)).toBe(true)
    expect(crossedBoundary({ starts_at: "2026-12-16T09:40:00Z", ends_at: "2026-12-17T00:00:00Z" }, from, NOW)).toBe(false)
  })
})

describe("price checks", () => {
  const current = [
    { variant_id: "pos", mrp: 30, manual_offer_price: null, synced_selling_price: 27, is_pos_synced: true },
    { variant_id: "stale", mrp: 300, manual_offer_price: 270, synced_selling_price: 260, is_pos_synced: true },
    { variant_id: "own", mrp: 240, manual_offer_price: 199, synced_selling_price: null, is_pos_synced: false },
  ]
  const codes = (changes: Parameters<typeof validatePricingChanges>[1]) =>
    validatePricingChanges(current, changes).map((e) => `${e.variant_id}:${e.code}`)

  it("keeps POS MRPs and requires web-only prices below the POS price", () => {
    expect(codes([{ variant_id: "pos", mrp: 32, offer_price: null }])).toEqual(["pos:pos_mrp"])
    expect(codes([{ variant_id: "pos", mrp: 30, offer_price: 27 }])).toEqual(["pos:offer_not_below_pos"])
    expect(codes([{ variant_id: "pos", offer_price: 25 }])).toEqual([])
  })

  it("lets an undercut price stay while other variants change, but not be set again", () => {
    expect(codes([{ variant_id: "stale", offer_price: 270 }, { variant_id: "own", offer_price: 189 }])).toEqual([])
    expect(codes([{ variant_id: "stale", offer_price: 265 }])).toEqual(["stale:offer_not_below_pos"])
    expect(codes([{ variant_id: "stale", offer_price: null }])).toEqual([])
  })

  it("checks prices against the MRP", () => {
    expect(codes([{ variant_id: "own", offer_price: 250 }])).toEqual(["own:offer_above_mrp"])
    expect(codes([{ variant_id: "own", mrp: null, offer_price: 100 }])).toEqual(["own:offer_without_mrp"])
    expect(codes([{ variant_id: "own", mrp: -1, offer_price: null }])).toEqual(["own:mrp_negative"])
    expect(codes([{ variant_id: "x", offer_price: null }])).toEqual(["x:unknown_variant"])
    expect(codes([{ variant_id: "own", offer_price: 100 }, { variant_id: "own", offer_price: 90 }])).toEqual(["own:duplicate_variant"])
  })
})
