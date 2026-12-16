/** How a sale works out each variant's price from its MRP. */
export type SaleDiscountType = "percent" | "amount_off" | "fixed_price"

/** What a sale (an offer price list) is now, worked out from its status and dates. */
export type SaleState = "running" | "upcoming" | "draft" | "ended"

/** Why a variant costs what it costs. */
export type VariantPriceSource = "mrp" | "offer" | "pos" | "sale"

/** A sale price that only a customer group gets. */
export interface VariantGroupPrice {
  price_list_id: string
  title: string
  amount: number
  customer_group_ids: string[]
  customer_group_names: string[]
}

/** One variant's prices, as the product page shows them. */
export interface VendorVariantPricing {
  variant_id: string
  title: string
  sku: string | null
  currency_code: string
  /** The variant's base price (MRP). */
  mrp: number | null
  /** The store's own selling price, from its managed offer price list. */
  manual_offer_price: number | null
  /** The selling price synced from the store's POS (GoFrugal), if any. */
  synced_selling_price: number | null
  /** True when the store's POS sets this variant's MRP and selling price. */
  is_pos_synced: boolean
  pos_provider_id: string | null
  /** Why the POS sync isn't pricing this variant right now, if it isn't. */
  pos_price_hold_reason: string | null
  /** The lowest running sale price everyone gets, with its sale. */
  public_sale: { price_list_id: string; title: string; amount: number; ends_at: string | null } | null
  /** Running sale prices only some customer groups get. */
  group_sales: VariantGroupPrice[]
  /** What every shopper pays today: the lowest of MRP, offer, POS price and public sales. */
  effective_price: number | null
  effective_source: VariantPriceSource | null
  /** Percent off MRP of the effective price, rounded down. */
  discount_pct: number
  /** True when a saved web-only price is no longer below the POS price, so it does nothing. */
  offer_overridden_by_pos: boolean
}

export interface VendorProductPricingResponse {
  product_id: string
  currency_code: string
  variants: VendorVariantPricing[]
}

export interface VendorSetProductPricingInput {
  variants: { variant_id: string; mrp?: number | null; offer_price: number | null }[]
}

/** The rule a sale was made with, kept so it can be edited and explained later. */
export interface SaleRule {
  discount_type: SaleDiscountType
  discount_value: number
  /** Round each price down to whole rupees. */
  round_down: boolean
  /** Also save prices for products that are already cheaper (off by default). */
  include_unchanged: boolean
}

export interface VendorSaleDTO {
  id: string
  title: string
  description: string | null
  state: SaleState
  status: string
  starts_at: string | null
  ends_at: string | null
  customer_group_ids: string[]
  customer_group_names: string[]
  /** Null for price lists made before sales had rules. */
  rule: SaleRule | null
  /** Products chosen when the sale was set up. */
  product_ids: string[]
  /** Variants with a sale price saved. */
  priced_variant_count: number
  /** Variants whose MRP changed since the sale was saved. */
  mrp_changed_variant_count: number
  created_at: string
  updated_at: string
}

/** One variant in a sale preview or a saved sale. */
export interface SaleVariantLine {
  product_id: string
  product_title: string
  variant_id: string
  variant_title: string
  mrp: number | null
  /** What everyone pays now, without this sale. */
  current_price: number | null
  current_source: VariantPriceSource | null
  /** The price this sale gives. */
  sale_price: number | null
  /** True when the sale price is lower than what customers pay now. */
  lowers_price: boolean
  /** True when the sale saves a price for this variant. */
  will_save: boolean
}
