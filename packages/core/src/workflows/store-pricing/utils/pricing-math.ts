import type { SaleDiscountType, SaleState, VariantPriceSource } from "@mercurjs/types"

export type DiscountRule = {
  discount_type: SaleDiscountType
  discount_value: number
  round_down: boolean
}

const roundPaise = (n: number) => Math.round(n * 100) / 100

/** The price a sale gives a variant with this MRP. Never below zero or above the MRP. */
export function salePriceFor(mrp: number, rule: DiscountRule): number {
  let price: number
  switch (rule.discount_type) {
    case "percent":
      price = mrp * (1 - Math.min(Math.max(rule.discount_value, 0), 100) / 100)
      break
    case "amount_off":
      price = mrp - Math.max(rule.discount_value, 0)
      break
    default:
      price = rule.discount_value
  }
  price = Math.min(Math.max(price, 0), mrp)
  return rule.round_down ? Math.floor(price) : roundPaise(price)
}

/** Percent off MRP, rounded down so it is never overstated. */
export function discountPct(mrp: number | null, price: number | null): number {
  if (!mrp || price === null || price >= mrp) return 0
  return Math.floor(((mrp - price) / mrp) * 100)
}

type Candidate = { amount: number | null | undefined; source: VariantPriceSource }

/**
 * What every shopper pays: the lowest of the prices that apply, as Medusa
 * picks it. A sale, selling or POS price only counts as the reason when it is
 * below the MRP; one equal to the MRP is no discount, so the MRP is the
 * reason. On a tie the more specific reason wins (sale, then offer, then POS).
 */
export function effectivePrice(input: {
  mrp: number | null
  offer: number | null
  pos: number | null
  sale: number | null
}): { price: number | null; source: VariantPriceSource | null } {
  const candidates: Candidate[] = [
    { amount: input.sale, source: "sale" },
    { amount: input.offer, source: "offer" },
    { amount: input.pos, source: "pos" },
  ]
  let best: Candidate | null = null
  for (const c of candidates) {
    if (c.amount === null || c.amount === undefined) continue
    if (!best || (c.amount as number) < (best.amount as number)) best = c
  }
  if (input.mrp !== null && (!best || (best.amount as number) >= input.mrp)) {
    return { price: input.mrp, source: "mrp" }
  }
  return best ? { price: best.amount as number, source: best.source } : { price: null, source: null }
}

/** Whether a price list's dates and status let it apply at `now`. */
export function isRunning(list: { status: string; starts_at?: Date | string | null; ends_at?: Date | string | null }, now: Date): boolean {
  return saleState(list, now) === "running"
}

export function saleState(
  list: { status: string; starts_at?: Date | string | null; ends_at?: Date | string | null },
  now: Date
): SaleState {
  if (list.status !== "active") return "draft"
  if (list.ends_at && new Date(list.ends_at).getTime() <= now.getTime()) return "ended"
  if (list.starts_at && new Date(list.starts_at).getTime() > now.getTime()) return "upcoming"
  return "running"
}

export type PricingChange = {
  variant_id: string
  /** Undefined: leave the MRP as it is. */
  mrp?: number | null
  offer_price: number | null
}

export type PricingCurrent = {
  variant_id: string
  mrp: number | null
  manual_offer_price: number | null
  synced_selling_price: number | null
  is_pos_synced: boolean
}

export type PricingError = { variant_id: string; code: string; message: string }

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`

/**
 * Checks a product's price changes. A POS-synced variant's MRP comes from the
 * POS, and its own price must stay below the POS price or it would do nothing.
 * A saved price that a later POS sync undercut is only checked when it changes,
 * so it never blocks edits to other variants.
 */
export function validatePricingChanges(current: PricingCurrent[], changes: PricingChange[]): PricingError[] {
  const errors: PricingError[] = []
  const byId = new Map(current.map((c) => [c.variant_id, c]))
  const seen = new Set<string>()
  for (const ch of changes) {
    const cur = byId.get(ch.variant_id)
    const err = (code: string, message: string) => errors.push({ variant_id: ch.variant_id, code, message })
    if (!cur) {
      err("unknown_variant", "This variant isn't part of the product.")
      continue
    }
    if (seen.has(ch.variant_id)) {
      err("duplicate_variant", "This variant is listed twice.")
      continue
    }
    seen.add(ch.variant_id)

    const mrpChanged = ch.mrp !== undefined && ch.mrp !== cur.mrp
    if (mrpChanged && cur.is_pos_synced) {
      err("pos_mrp", "The MRP of this variant comes from the POS sync and can't be changed here.")
      continue
    }
    const mrp = ch.mrp === undefined ? cur.mrp : ch.mrp
    if (mrp !== null && mrp < 0) {
      err("mrp_negative", "MRP can't be negative.")
      continue
    }
    const offer = ch.offer_price
    if (offer === null) continue
    if (offer < 0) {
      err("offer_negative", "Selling price can't be negative.")
      continue
    }
    if (mrp === null) {
      err("offer_without_mrp", "Enter the MRP before a selling price.")
      continue
    }
    if (offer > mrp) {
      err("offer_above_mrp", `Selling price can't be more than the MRP (${money(mrp)}).`)
      continue
    }
    const offerChanged = offer !== cur.manual_offer_price
    if (offerChanged && cur.synced_selling_price !== null && offer >= cur.synced_selling_price) {
      err(
        "offer_not_below_pos",
        `Must be lower than the POS price (${money(cur.synced_selling_price)}), or customers keep paying the POS price.`
      )
    }
  }
  return errors
}

/** The offer price to store: none when it equals the MRP, since that is no discount. */
export function offerToStore(offer: number | null, mrp: number | null): number | null {
  if (offer === null) return null
  if (mrp !== null && offer === mrp) return null
  return offer
}

export type SaleLineInput = {
  variant_id: string
  mrp: number | null
  current_price: number | null
}

/**
 * The price a sale gives each variant, whether that is lower than what
 * shoppers pay now, and whether to save it. Variants without an MRP get no
 * price. Prices that change nothing are skipped unless `include_unchanged`.
 */
export function planSaleLines(
  lines: SaleLineInput[],
  rule: DiscountRule & { include_unchanged: boolean }
): { variant_id: string; sale_price: number | null; lowers_price: boolean; will_save: boolean }[] {
  return lines.map((line) => {
    if (line.mrp === null || line.mrp <= 0) {
      return { variant_id: line.variant_id, sale_price: null, lowers_price: false, will_save: false }
    }
    const sale = salePriceFor(line.mrp, rule)
    const lowers = line.current_price === null ? sale < line.mrp : sale < line.current_price
    return { variant_id: line.variant_id, sale_price: sale, lowers_price: lowers, will_save: lowers || (rule.include_unchanged && sale < line.mrp) }
  })
}

/** Products a scheduled sale starts or ends for between two moments, so search can be refreshed. */
export function crossedBoundary(
  list: { starts_at?: Date | string | null; ends_at?: Date | string | null },
  from: Date,
  to: Date
): boolean {
  const inWindow = (d: Date | string | null | undefined) => {
    if (!d) return false
    const t = new Date(d).getTime()
    return t > from.getTime() && t <= to.getTime()
  }
  return inWindow(list.starts_at) || inWindow(list.ends_at)
}
