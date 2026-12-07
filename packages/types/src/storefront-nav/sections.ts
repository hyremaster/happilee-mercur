export enum StorefrontSectionType {
  HERO_BANNER = "hero_banner",
  PROMO_BANNER = "promo_banner",
  CATEGORY_TILES = "category_tiles",
  ATTRIBUTE_TILES = "attribute_tiles",
  BRAND_STRIP = "brand_strip",
  PRODUCT_RAIL = "product_rail",
}

export enum ProductRailSource {
  CATEGORY = "category",
  COLLECTION = "collection",
  TAG = "tag",
  BRAND = "brand",
  ATTRIBUTE = "attribute",
  MANUAL = "manual",
  BUY_AGAIN = "buy_again",
}

export enum ProductRailSort {
  DEFAULT = "default",
  NEWEST = "newest",
  PRICE_ASC = "price_asc",
  PRICE_DESC = "price_desc",
  DISCOUNT = "discount",
}

export interface BannerSectionConfig {
  image_url?: string | null
  mobile_image_url?: string | null
  cta_label?: string | null
  cta_url?: string | null
  accent_tint?: string | null
  badge_text?: string | null
}

export interface CategoryTilesSectionConfig {
  category_ids?: string[]
  limit?: number
  only_home_tiles?: boolean
}

export interface AttributeTilesSectionConfig {
  attribute_handle: string
  possible_value_ids?: string[]
  limit?: number
}

export interface BrandStripSectionConfig {
  brand_ids?: string[]
  featured_only?: boolean
  limit?: number
}

export interface ProductRailSectionConfig {
  source: ProductRailSource
  category_id?: string | null
  collection_id?: string | null
  tag_id?: string | null
  brand_id?: string | null
  attribute_handle?: string | null
  attribute_value?: string | null
  product_ids?: string[]
  sort?: ProductRailSort
  limit?: number
  show_countdown?: boolean
}

export type StorefrontSectionConfig =
  | BannerSectionConfig
  | CategoryTilesSectionConfig
  | AttributeTilesSectionConfig
  | BrandStripSectionConfig
  | ProductRailSectionConfig
  | Record<string, unknown>

export interface StorefrontSectionDTO {
  id: string
  seller_id: string
  page_slug: string
  type: StorefrontSectionType
  title: string | null
  subtitle: string | null
  see_all_url: string | null
  config: StorefrontSectionConfig
  rank: number
  is_active: boolean
  starts_at: Date | string | null
  ends_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
  deleted_at: Date | string | null
}

export interface ProductRailQueryDescriptor {
  source: ProductRailSource
  category_id?: string
  collection_id?: string
  tag_id?: string
  brand_id?: string
  attribute?: Record<string, string>
  product_ids?: string[]
  sort?: ProductRailSort
  limit: number
}

export interface ResolvedStorefrontSection {
  id: string
  type: StorefrontSectionType
  title: string | null
  subtitle: string | null
  see_all_url: string | null
  rank: number
  config: Record<string, unknown>
  /** Ready-to-call query descriptor for `product_rail` sections (supports "See all" & `?hydrate=false`). */
  query?: ProductRailQueryDescriptor
  /** Hydrated items (categories, attribute values, brands, or products) when `hydrate !== false`. */
  items?: unknown[]
}

export interface StorefrontPageResponse {
  page_slug: string
  hydrated: boolean
  sections: ResolvedStorefrontSection[]
}
