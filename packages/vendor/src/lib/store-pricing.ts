/** Rupee-style amount for the store's currency, e.g. ₹1,250 or ₹84.15. */
export function formatMoney(amount: number | null | undefined, currency: string): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—"
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount)
  } catch {
    return String(amount)
  }
}

/** A typed amount, or null when empty or not a number. */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null
  const s = raw.replace(/[^0-9.]/g, "")
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Percent off MRP, rounded down so it is never overstated. */
export function pctOff(mrp: number | null, price: number | null): number {
  if (!mrp || price === null || price >= mrp) return 0
  return Math.floor(((mrp - price) / mrp) * 100)
}

/** The price for a percent off MRP, rounded down to whole rupees. */
export function priceForPct(mrp: number, pct: number): number {
  return Math.floor(mrp * (1 - Math.min(Math.max(pct, 0), 100) / 100))
}

export type PriceRowState = {
  mrp: number | null
  offer: number | null
  /** The selling price saved now, to tell an unchanged price from a new one. */
  savedOffer: number | null
  synced: number | null
  isPos: boolean
  savedMrp: number | null
}

export type PriceRowError = "mrpRequired" | "mrpNegative" | "offerAboveMrp" | "offerNotBelowPos" | "posMrp"

/** The same checks the server makes, so mistakes show before saving. */
export function priceRowError(row: PriceRowState): PriceRowError | null {
  if (row.isPos && row.mrp !== row.savedMrp) return "posMrp"
  if (row.mrp !== null && row.mrp < 0) return "mrpNegative"
  if (row.offer === null) return null
  if (row.mrp === null) return "mrpRequired"
  if (row.offer > row.mrp) return "offerAboveMrp"
  if (row.offer !== row.savedOffer && row.synced !== null && row.offer >= row.synced) return "offerNotBelowPos"
  return null
}

export type PriceSource = "mrp" | "offer" | "pos" | "sale"

/** What shoppers would pay with these prices: the lowest that applies. */
export function previewPays(input: { mrp: number | null; offer: number | null; synced: number | null; sale: number | null }): {
  price: number | null
  source: PriceSource | null
} {
  const candidates: [number | null, PriceSource][] = [
    [input.sale, "sale"],
    [input.offer, "offer"],
    [input.synced, "pos"],
  ]
  let best: [number, PriceSource] | null = null
  for (const [amount, source] of candidates) {
    if (amount === null) continue
    if (!best || amount < best[0]) best = [amount, source]
  }
  // A price equal to the MRP is no discount, so the MRP is the reason.
  if (input.mrp !== null && (!best || best[0] >= input.mrp)) return { price: input.mrp, source: "mrp" }
  return best ? { price: best[0], source: best[1] } : { price: null, source: null }
}
