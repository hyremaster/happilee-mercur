import type { StoreFeatureMap } from "../marketplace/features"

export enum MegaMenuSourceType {
  SUBCATEGORIES = "subcategories",
  BRANDS = "brands",
  ATTRIBUTE_VALUES = "attribute_values",
  CUSTOM_LINKS = "custom_links",
}

export enum MegaMenuMode {
  CURATED = "curated",
  AUTO = "auto",
}

export enum MegaMenuTargetType {
  CATEGORY = "category",
  BRAND = "brand",
  ATTRIBUTE_VALUE = "attribute_value",
  URL = "url",
}

export interface MegaMenuItemDTO {
  id: string
  section_id: string
  target_type: MegaMenuTargetType
  target_id: string | null
  label_override: string | null
  href_override: string | null
  rank: number
  created_at: Date | string
  updated_at: Date | string
  deleted_at: Date | string | null
}

export interface MegaMenuSectionDTO {
  id: string
  category_merchandising_id: string
  title: string
  source_type: MegaMenuSourceType
  attribute_handle: string | null
  mode: MegaMenuMode
  max_items: number
  show_view_all: boolean
  rank: number
  is_active: boolean
  items?: MegaMenuItemDTO[]
  created_at: Date | string
  updated_at: Date | string
  deleted_at: Date | string | null
}

export interface CategoryMerchandisingDTO {
  id: string
  seller_id: string
  product_category_id: string
  nav_label: string | null
  show_in_nav: boolean
  show_in_home_tiles: boolean
  nav_rank: number
  tile_image_url: string | null
  mega_image_url: string | null
  accent_tint: string | null
  mega_cta_url: string | null
  metadata: Record<string, unknown> | null
  sections?: MegaMenuSectionDTO[]
  created_at: Date | string
  updated_at: Date | string
  deleted_at: Date | string | null
}

export interface ResolvedMegaMenuItem {
  id: string | null
  type: MegaMenuTargetType
  handle: string | null
  label: string
  href: string | null
  logo_url?: string | null
  icon?: string | null
}

export interface ResolvedMegaMenuSection {
  id: string | null
  title: string
  source_type: MegaMenuSourceType
  attribute_handle: string | null
  mode: MegaMenuMode
  show_view_all: boolean
  items: ResolvedMegaMenuItem[]
}

export interface ResolvedNavSubcategory {
  id: string
  handle: string
  name: string
  rank: number
}

export interface ResolvedNavCategory {
  id: string
  handle: string
  name: string
  nav_label: string
  nav_rank: number
  show_in_nav: boolean
  show_in_home_tiles: boolean
  tile_image_url: string | null
  mega_image_url: string | null
  accent_tint: string | null
  mega_cta_url: string | null
  subcategories: ResolvedNavSubcategory[]
  sections: ResolvedMegaMenuSection[]
}

export interface ResolvedFeaturedBrand {
  id: string
  handle: string
  name: string
  logo_url: string | null
  rank: number
}

export interface StoreNavigationResponse {
  features: StoreFeatureMap
  categories: ResolvedNavCategory[]
  featured_brands: ResolvedFeaturedBrand[]
}

export * from "./sections"
