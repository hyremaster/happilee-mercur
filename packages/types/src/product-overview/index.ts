/**
 * The vendor Products workspace: what each product needs before it can go on
 * the store, stock per branch, and recent sales.
 */

/** Needed before a product can go on the store. */
export type ProductRequiredCheck = "photo" | "category" | "price" | "attributes"
/** Not needed to go live, but helps a product sell. */
export type ProductRecommendedCheck = "stock" | "description" | "brand"

export type ProductOverviewView =
  | "all"
  | "live"
  | "not_live"
  | "ready"
  | "attention"
  | "out_of_stock"
  | "discounted"
  | "no_photo"
  | "no_category"
  | "no_description"

export type ProductOverviewSort = "best" | "low_stock" | "ready" | "name" | "updated"

export interface ProductBranchStock {
  location_id: string
  name: string
  /** On the shelf. */
  stocked: number
  /** Held for orders that aren't packed yet. */
  reserved: number
  /** Can be sold: on the shelf minus held. */
  available: number
}

export interface ProductOverviewRow {
  id: string
  title: string
  handle: string
  status: string
  is_live: boolean
  thumbnail: string | null
  image_count: number
  description_length: number
  brand: { id: string; name: string } | null
  categories: { id: string; name: string }[]
  skus: string[]
  variant_count: number
  /** True when a catalogue sync created and updates the product. */
  is_synced: boolean
  currency_code: string
  /** Lowest MRP across variants. */
  mrp: number | null
  /** Lowest price shoppers pay across variants. */
  price: number | null
  discount_pct: number
  on_sale: boolean
  stock: ProductBranchStock[]
  available_total: number
  sold_30d: number
  sold_prev_30d: number
  revenue_30d: number
  missing_required: ProductRequiredCheck[]
  missing_recommended: ProductRecommendedCheck[]
  /** Required attributes of the product's categories without a value. */
  missing_attributes: { id: string; name: string }[]
  can_go_live: boolean
  updated_at: string | null
}

export interface ProductOverviewHealth {
  total: number
  live: number
  not_live: number
  ready: number
  need_photo: number
  need_photo_not_live: number
  out_of_stock: number
  out_of_stock_live: number
  views: Record<ProductOverviewView, number>
}

export interface VendorProductOverviewResponse {
  rows: ProductOverviewRow[]
  count: number
  offset: number
  limit: number
  health: ProductOverviewHealth
  brands: { id: string; name: string }[]
  categories: { id: string; name: string }[]
  has_sync: boolean
}

/** `part=rows`: one page of products. */
export type VendorProductOverviewRowsResponse = Pick<VendorProductOverviewResponse, "rows" | "count" | "offset" | "limit">
/** `part=counts`: numbers and filter lists for the whole catalogue. */
export type VendorProductOverviewCountsResponse = Pick<VendorProductOverviewResponse, "health" | "brands" | "categories" | "has_sync">

export interface VendorProductOverviewDetailResponse {
  product: ProductOverviewRow
}

export type VendorProductBatchAction = "publish" | "unpublish" | "set_category" | "set_brand"

export interface VendorProductBatchResponse {
  updated: string[]
  skipped: { id: string; missing: ProductRequiredCheck[] }[]
}

export type AttributeLibrarySource = "marketplace" | "store"

export interface AttributeLibraryEntry {
  id: string
  name: string
  handle: string
  ui_component: string
  is_required: boolean
  is_filterable: boolean
  source: AttributeLibrarySource
  values: { id: string; value: string }[]
  categories: { id: string; name: string }[]
  /** Products of this store in the attribute's categories. */
  in_categories: number
  /** Of those, how many have a value. */
  used_by: number
}

export interface VendorAttributeLibraryResponse {
  attributes: AttributeLibraryEntry[]
}
