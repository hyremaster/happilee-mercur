export const SearchEvents = {
  PRODUCTS_CHANGED: "search.products.changed",
  PRODUCTS_DELETED: "search.products.deleted",
  BRANCH_STOCK_CHANGED: "search.branch_stock.changed",
  SELLER_STATUS_CHANGED: "search.seller_status.changed",
  ENTITIES_CHANGED: "search.entities.changed",
} as const

export type SearchSortOption =
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "discount_desc"
  | "newest"
  | "popularity"
  | "rating"

export type SearchStockState = "in_stock" | "low_stock" | "out_of_stock"

export interface SearchProductDocument {
  id: string
  seller_id: string
  seller_handle: string
  seller_status: string
  handle: string
  thumbnail?: string
  title: string
  subtitle?: string
  description?: string
  aliases?: string[]
  brand_id?: string
  brand?: string
  brand_handle?: string
  form?: string
  therapeutic_class?: string
  generic_category?: string
  composition?: string
  attributes_kv?: string[]
  category_ids?: string[]
  category_names?: string[]
  collection_id?: string
  collection_title?: string
  tags?: string[]
  skus?: string[]
  barcodes?: string[]
  variant_titles?: string[]
  requires_prescription: boolean
  price_min: number
  price_max: number
  mrp_min?: number
  discount_pct: number
  has_any_stock: boolean
  rating: number
  review_count: number
  popularity_score: number
  created_at: number
}

export interface SearchBranchStockDocument {
  /** Composite key: `${product_id}__${location_id}` */
  id: string
  product_id: string
  seller_id: string
  location_id: string
  /** 2 = in_stock, 1 = low_stock, 0 = out_of_stock */
  availability_rank: number
  stock_state: SearchStockState
  updated_at: number
}

export interface SearchSuggestionEntityDocument {
  /** Composite key: `${seller_id}__${entity_type}__${entity_id}` */
  id: string
  seller_id: string
  entity_type: "brand" | "category"
  entity_id: string
  name: string
  handle: string
  product_count: number
}

export interface SearchProductFilters {
  category_ids?: string[]
  brands?: string[]
  brand_ids?: string[]
  forms?: string[]
  therapeutic_classes?: string[]
  generic_categories?: string[]
  tags?: string[]
  /** Attribute filters in `AttributeName:Value` format (matches `attributes_kv`). */
  attributes?: string[]
  price_min?: number
  price_max?: number
  discount_min?: number
  in_stock_only?: boolean
  requires_prescription?: boolean
}

export interface SearchProductsInput {
  seller_id: string
  query?: string
  page?: number
  limit?: number
  location_id?: string | null
  sort?: SearchSortOption
  filters?: SearchProductFilters
  facet_query?: string
}

export interface SearchFacetBucket {
  value: string
  count: number
  highlighted?: string
}

export interface SearchFacetGroup {
  field: string
  counts: SearchFacetBucket[]
}

export interface SearchProductHit {
  id: string
  title: string
  subtitle: string | null
  handle: string
  thumbnail: string | null
  brand: string | null
  brand_id: string | null
  brand_handle: string | null
  form: string | null
  therapeutic_class: string | null
  generic_category: string | null
  composition: string | null
  category_ids: string[]
  category_names: string[]
  tags: string[]
  price_min: number
  price_max: number
  mrp_min: number | null
  discount_pct: number
  requires_prescription: boolean
  has_any_stock: boolean
  stock_state: SearchStockState | null
  rating: number
  review_count: number
  highlights?: Record<string, string>
}

export interface SearchProductsResult {
  products: SearchProductHit[]
  count: number
  page: number
  limit: number
  total_pages: number
  processing_time_ms: number
  query: string
  facets: SearchFacetGroup[]
  fallback_products?: SearchProductHit[]
  did_you_mean?: string | null
  engine: "typesense" | "postgres_fallback"
}

export interface SearchSuggestResult {
  query: string
  processing_time_ms: number
  products: SearchProductHit[]
  brands: { id: string; name: string; handle: string; product_count: number }[]
  categories: { id: string; name: string; handle: string; product_count: number }[]
  popular_queries: string[]
  engine: "typesense" | "postgres_fallback"
}

export interface SearchSynonymDTO {
  id: string
  seller_id: string
  synonym_key: string
  root: string | null
  terms: string[]
  is_active: boolean
  created_at: Date
  updated_at: Date
}

export interface SearchOverrideDTO {
  id: string
  seller_id: string
  name: string
  query: string
  match_type: "exact" | "contains"
  pinned_product_ids: string[]
  hidden_product_ids: string[]
  filter_by: string | null
  is_active: boolean
  created_at: Date
  updated_at: Date
}

export interface SearchAnalyticsEntry {
  query: string
  count: number
}

export interface SearchAnalyticsResult {
  popular_queries: SearchAnalyticsEntry[]
  nohits_queries: SearchAnalyticsEntry[]
}

export interface SearchHealthResult {
  enabled: boolean
  healthy: boolean
  engine: "typesense"
  host: string | null
  active_products_collection: string | null
  collections: {
    name: string
    num_documents: number
  }[]
  memory_used_bytes?: number
  error?: string
}
