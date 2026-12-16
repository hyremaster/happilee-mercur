import { describe, expect, test } from "bun:test"

import { formatMoney, parseAmount, pctOff, previewPays, priceForPct, priceRowError } from "../store-pricing"

const row = { mrp: 300, offer: null, savedOffer: null, synced: null, isPos: false, savedMrp: 300 }

describe("store pricing helpers", () => {
  test("amounts and percentages", () => {
    expect(parseAmount("₹1,250")).toBe(1250)
    expect(parseAmount("")).toBeNull()
    expect(parseAmount(null)).toBeNull()
    expect(pctOff(240, 199)).toBe(17)
    expect(pctOff(240, 260)).toBe(0)
    expect(priceForPct(240, 15)).toBe(204)
    expect(formatMoney(1250, "inr")).toBe("₹1,250")
    expect(formatMoney(null, "inr")).toBe("—")
  })

  test("row checks match the server's", () => {
    expect(priceRowError({ ...row, offer: 250 })).toBeNull()
    expect(priceRowError({ ...row, offer: 350 })).toBe("offerAboveMrp")
    expect(priceRowError({ ...row, mrp: null, offer: 10 })).toBe("mrpRequired")
    expect(priceRowError({ ...row, isPos: true, mrp: 320 })).toBe("posMrp")
    expect(priceRowError({ ...row, isPos: true, synced: 280, offer: 285 })).toBe("offerNotBelowPos")
    // A saved price a later POS price undercut stays allowed while unchanged.
    expect(priceRowError({ ...row, isPos: true, synced: 260, offer: 270, savedOffer: 270 })).toBeNull()
  })

  test("preview picks the lowest price and its reason", () => {
    expect(previewPays({ mrp: 30, offer: null, synced: 27, sale: null })).toEqual({ price: 27, source: "pos" })
    expect(previewPays({ mrp: 300, offer: 270, synced: 285, sale: 260 })).toEqual({ price: 260, source: "sale" })
    expect(previewPays({ mrp: null, offer: null, synced: null, sale: null })).toEqual({ price: null, source: null })
    expect(previewPays({ mrp: 630, offer: null, synced: 630, sale: null })).toEqual({ price: 630, source: "mrp" })
  })
})
