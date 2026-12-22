export const SearchEvents = {
  PRODUCTS_CHANGED: "search.products.changed",
  PRODUCTS_DELETED: "search.products.deleted",
  BRANCH_STOCK_CHANGED: "search.branch_stock.changed",
  SELLER_STATUS_CHANGED: "search.seller_status.changed",
  ENTITIES_CHANGED: "search.entities.changed",
  /** Payload `{ seller_id }`: rebuild one store's documents in the background. */
  SELLER_REINDEX_REQUESTED: "search.seller.reindex_requested",
  /** Payload `{}`: full marketplace rebuild with a zero-downtime collection swap. */
  FULL_REINDEX_REQUESTED: "search.full.reindex_requested",
} as const

/**
 * Facet range buckets shared by the Typesense query and the Postgres fallback,
 * so both engines return the same bucket labels. `max` is exclusive.
 */
/**
 * Price ranges for the price facet and the `price_ranges` filter. `min` is
 * inclusive and `max` exclusive, in rupees; the bounds match the storefront's
 * ranges (Under 250, 250-500, 500-1,000, 1,000-2,500, Above 2,500).
 */
export const SEARCH_PRICE_BUCKETS: { label: string; min: number; max: number }[] = [
  { label: "under_250", min: 0, max: 250 },
  { label: "250_500", min: 250, max: 500.01 },
  { label: "500_1000", min: 500.01, max: 1000.01 },
  { label: "1000_2500", min: 1000.01, max: 2500.01 },
  { label: "above_2500", min: 2500.01, max: 100000000 },
]

export const SEARCH_RATING_BUCKETS: { label: string; min: number; max: number }[] = [
  { label: "4_5", min: 4, max: 6 },
  { label: "3_4", min: 3, max: 4 },
  { label: "2_3", min: 2, max: 3 },
  { label: "0_2", min: 0, max: 2 },
]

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
  /**
   * The store's own synonym terms that match this product, written at index
   * time so one store's synonyms never change another store's results.
   */
  synonym_terms?: string[]
  /** Unix seconds of the index run that wrote this document (stale sweeps). */
  indexed_at?: number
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
  /** Labels from `SEARCH_PRICE_BUCKETS`; several are OR-ed. */
  price_ranges?: string[]
  price_min?: number
  price_max?: number
  discount_min?: number
  /** Lowest average rating, inclusive. */
  rating_min?: number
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
  /**
   * True when results come from the Postgres fallback: relevance ranking is
   * unavailable and only the first candidates are filtered.
   */
  degraded?: boolean
}

export interface SearchSuggestResult {
  query: string
  processing_time_ms: number
  products: SearchProductHit[]
  brands: { id: string; name: string; handle: string; product_count: number }[]
  categories: { id: string; name: string; handle: string; product_count: number }[]
  /**
   * Empty query: the store's trending terms (vendor pins first, then terms
   * shoppers picked products for). Typed query: trending terms that start
   * with it. Always product text, never raw shopper input.
   */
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
  is_active: boolean
  created_at: Date
  updated_at: Date
}

export interface SearchAnalyticsEntry {
  query: string
  count: number
  /** The same count over the period just before, for popular searches. */
  previous_count?: number
}

/** Totals for one period. */
export interface SearchAnalyticsTotals {
  searches: number
  /** Searches that found nothing. */
  nohits: number
  /**
   * Different shoppers who picked a product from search. Null when the period
   * reaches past the days picks are kept for.
   */
  pickers: number | null
}

export interface SearchAnalyticsResult {
  popular_queries: SearchAnalyticsEntry[]
  nohits_queries: SearchAnalyticsEntry[]
  /** Days of history the lists cover. */
  window_days: number
  /** This period, and the period of the same length just before it. */
  summary: { current: SearchAnalyticsTotals; previous: SearchAnalyticsTotals }
}

/** What the shopper did with a product found by search. */
export type SearchPickAction = "click" | "add_to_cart"

/** One search pick, sent by the storefront (anonymous session, no customer link). */
export interface SearchPickInput {
  seller_id: string
  /** Anonymous random id kept by the browser; stored only as a hash. */
  session_id: string
  query: string
  product_id: string
  action: SearchPickAction
  /** Override the time (tests and backfills). */
  at?: Date
}

export interface SearchPickResult {
  recorded: boolean
  /** The clean term the pick counted toward, from the product's own text. */
  label: string | null
}

export type SearchTrendingMode = "pinned" | "hidden"

export interface SearchTrendingTermDTO {
  id: string
  seller_id: string
  label: string
  term_key: string
  mode: SearchTrendingMode
  rank: number
  created_at: string | Date
}

/** Why an automatic term is left out of the trending list. */
export type SearchTrendingExclusion = "hidden" | "sensitive" | "too_few_shoppers" | "too_few_days"

export interface SearchTrendingCandidate {
  term_key: string
  label: string
  /** Different shoppers who picked a product for this term in the window. */
  shoppers: number
  /** Different days it was picked on. */
  days: number
  /** Recency-weighted shopper-days. */
  score: number
  excluded: SearchTrendingExclusion | null
}

export interface SearchTrendingOverview {
  /** The list the storefront shows: pinned terms, then automatic ones. */
  trending: string[]
  pinned: SearchTrendingTermDTO[]
  hidden: SearchTrendingTermDTO[]
  candidates: SearchTrendingCandidate[]
  window_days: number
  min_shoppers: number
  min_days: number
}

export interface SearchHealthResult {
  enabled: boolean
  healthy: boolean
  engine: "typesense"
  host: string | null
  active_products_collection: string | null
  active_branch_stock_collection: string | null
  collections: {
    name: string
    num_documents: number
  }[]
  memory_used_bytes?: number
  error?: string
}
