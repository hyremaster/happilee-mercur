import { MedusaError } from "@medusajs/framework/utils"

export type StoreProductSort =
  | "default"
  | "newest"
  | "price_asc"
  | "price_desc"
  | "discount"

export type PricedProductCandidate = {
  id: string
  created_at?: Date | string | null
  variants?: {
    calculated_price?: {
      calculated_amount?: number | string | null
      original_amount?: number | string | null
    } | null
    prices?: {
      amount?: number | string | null
      currency_code?: string | null
    }[] | null
  }[] | null
}

const SORT_ALIASES: Record<string, StoreProductSort> = {
  default: "default",
  newest: "newest",
  "-created_at": "newest",
  price_asc: "price_asc",
  price: "price_asc",
  price_desc: "price_desc",
  "-price": "price_desc",
  discount: "discount",
  "-discount": "discount",
}

export function parseStoreProductSort(raw: unknown): StoreProductSort {
  if (raw === undefined || raw === null || raw === "") {
    return "default"
  }
  if (typeof raw !== "string") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid sort value. Expected one of: default, newest, price_asc, price_desc, discount."
    )
  }
  const normalized = SORT_ALIASES[raw.trim().toLowerCase()]
  if (!normalized) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid sort '${raw}'. Expected one of: default, newest, price_asc, price_desc, discount.`
    )
  }
  return normalized
}

export function parsePriceBound(
  raw: unknown,
  paramName: "min_price" | "max_price"
): number | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined
  }
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${paramName} must be a non-negative number.`
    )
  }
  return value
}

function toTimestampMs(value: Date | string | null | undefined): number {
  if (!value) return 0
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(ms) ? 0 : ms
}

/**
 * Lowest non-negative variant price (selling price if a sale price list is
 * lower than MRP). Prefers INR prices when present so mixed-currency catalogs
 * stay consistent.
 */
export function lowestEffectivePrice(product: PricedProductCandidate): number {
  let minCalc = Number.POSITIVE_INFINITY
  let minInr = Number.POSITIVE_INFINITY
  let minAny = Number.POSITIVE_INFINITY

  for (const variant of product.variants ?? []) {
    const calcAmt = Number(variant.calculated_price?.calculated_amount)
    if (
      variant.calculated_price?.calculated_amount !== undefined &&
      variant.calculated_price?.calculated_amount !== null &&
      Number.isFinite(calcAmt) &&
      calcAmt >= 0 &&
      calcAmt < minCalc
    ) {
      minCalc = calcAmt
    }
    for (const p of variant.prices ?? []) {
      const amt = Number(p.amount)
      if (!Number.isFinite(amt) || amt < 0) continue
      if (amt < minAny) minAny = amt
      if (p.currency_code?.toLowerCase() === "inr" && amt < minInr) {
        minInr = amt
      }
    }
  }
  if (Number.isFinite(minCalc)) return minCalc
  return Number.isFinite(minInr) ? minInr : minAny
}

/** Highest relative discount across variants (MRP vs lower sale price). */
export function maxProductDiscountRatio(
  product: PricedProductCandidate
): number {
  let best = 0
  for (const variant of product.variants ?? []) {
    const calc = variant.calculated_price
    if (calc) {
      const orig = Number(calc.original_amount)
      const selling = Number(calc.calculated_amount)
      if (
        Number.isFinite(orig) &&
        Number.isFinite(selling) &&
        orig > 0 &&
        selling >= 0 &&
        orig > selling
      ) {
        best = Math.max(best, (orig - selling) / orig)
      }
    }

    const prices = variant.prices ?? []
    const inrAmounts = prices
      .filter((p) => p.currency_code?.toLowerCase() === "inr")
      .map((p) => Number(p.amount))
      .filter((n) => Number.isFinite(n) && n > 0)
    const amounts =
      inrAmounts.length >= 2
        ? inrAmounts
        : prices
            .map((p) => Number(p.amount))
            .filter((n) => Number.isFinite(n) && n > 0)

    if (amounts.length >= 2) {
      const max = Math.max(...amounts)
      const min = Math.min(...amounts)
      if (max > 0) {
        best = Math.max(best, (max - min) / max)
      }
    }
  }
  return best
}

export function filterAndSortProductCandidates(
  candidates: PricedProductCandidate[],
  options: {
    sort: StoreProductSort
    minPrice?: number
    maxPrice?: number
  }
): string[] {
  const { sort, minPrice, maxPrice } = options
  const hasPriceFilter = minPrice !== undefined || maxPrice !== undefined

  const enriched = candidates
    .map((c) => ({
      id: c.id,
      createdAt: toTimestampMs(c.created_at),
      price: lowestEffectivePrice(c),
      discount: maxProductDiscountRatio(c),
    }))
    .filter((entry) => {
      if (!hasPriceFilter) return true
      if (!Number.isFinite(entry.price)) return false
      if (minPrice !== undefined && entry.price < minPrice) return false
      if (maxPrice !== undefined && entry.price > maxPrice) return false
      return true
    })

  if (sort === "newest") {
    enriched.sort(
      (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)
    )
  } else if (sort === "price_asc") {
    enriched.sort((a, b) => {
      if (a.price !== b.price) return a.price - b.price
      return b.createdAt - a.createdAt || a.id.localeCompare(b.id)
    })
  } else if (sort === "price_desc") {
    enriched.sort((a, b) => {
      const pa = Number.isFinite(a.price) ? a.price : -1
      const pb = Number.isFinite(b.price) ? b.price : -1
      if (pa !== pb) return pb - pa
      return b.createdAt - a.createdAt || a.id.localeCompare(b.id)
    })
  } else if (sort === "discount") {
    enriched.sort((a, b) => {
      if (b.discount !== a.discount) return b.discount - a.discount
      return b.createdAt - a.createdAt || a.id.localeCompare(b.id)
    })
  }

  return enriched.map((e) => e.id)
}
