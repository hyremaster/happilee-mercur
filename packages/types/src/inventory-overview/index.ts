import type { ProductBranchStock } from "../product-overview"

/** The vendor Inventory page: what is on the shelf, held for orders and can be sold. */
export type InventoryOverviewView = "all" | "low" | "out"

export interface InventoryOverviewRow {
  /** The inventory item. */
  id: string
  title: string
  sku: string | null
  thumbnail: string | null
  /** At every branch shown to this person (or the chosen one). */
  stock: ProductBranchStock[]
  stocked_total: number
  reserved_total: number
  available_total: number
}

export interface InventoryOverviewCounts {
  /** Everything the person may see, before search. */
  total: number
  /** Matching the search, per tab. */
  views: Record<InventoryOverviewView, number>
}

/** Where shelf counts come from: a connected POS, or this panel. */
export interface InventoryCountSource {
  synced: boolean
  /** Last time stock was read from the POS successfully. */
  last_synced_at: string | null
}

export interface VendorInventoryOverviewResponse {
  rows: InventoryOverviewRow[]
  count: number
  offset: number
  limit: number
  counts: InventoryOverviewCounts
  branches: { id: string; name: string }[]
  source: InventoryCountSource
}

export interface InventoryBranchDetail extends ProductBranchStock {
  /** False when the item isn't kept at this branch. */
  is_kept: boolean
  /** The POS sets this count, so it can't be changed in the panel. */
  is_synced: boolean
  /** Not switched off at this branch. */
  is_available: boolean
}

export interface InventoryHeldOrder {
  id: string
  /** Null when stock was held by hand. */
  order_id: string | null
  display_id: number | null
  location_id: string
  quantity: number
  description: string | null
}

export interface InventoryOverviewDetail extends Omit<InventoryOverviewRow, "stock"> {
  /** The product it sells as; null when it has none, or several. */
  product: { id: string; title: string; is_live: boolean } | null
  variant_ids: string[]
  /** Not switched off for the whole store. */
  is_available: boolean
  branches: InventoryBranchDetail[]
  /** Newest first, at most 100. */
  held_orders: InventoryHeldOrder[]
}

export interface VendorInventoryOverviewDetailResponse {
  item: InventoryOverviewDetail
}
