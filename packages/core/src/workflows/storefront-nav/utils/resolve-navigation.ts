import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  MegaMenuMode,
  MegaMenuSourceType,
  MegaMenuTargetType,
  MercurModules,
  ResolvedFeaturedBrand,
  ResolvedMegaMenuItem,
  ResolvedMegaMenuSection,
  ResolvedNavCategory,
  ResolvedNavSubcategory,
  StoreNavigationResponse,
  resolveStoreFeatures,
} from "@mercurjs/types"

import { BrandModuleService } from "../../../modules/brand"
import MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { StorefrontNavModuleService } from "../../../modules/storefront-nav"
import {
  SellerCategoryNode,
  expandCategoryDescendantsFromList,
  listSellerActiveCategories,
} from "./category-tree"
import {
  getCachedSellerNavigation,
  setCachedSellerNavigation,
} from "./nav-cache"
import {
  ResolvedAttributePossibleValue,
  ResolvedSellerAttribute,
  listAttributesForSeller,
} from "./seller-attributes"

type StoredSection = {
  id: string
  title: string
  source_type: string
  attribute_handle: string | null
  mode: string
  max_items: number
  show_view_all: boolean
  rank: number
  is_active: boolean
  items?: StoredItem[]
}

type StoredItem = {
  id: string
  target_type: string
  target_id: string | null
  label_override: string | null
  href_override: string | null
  rank: number
}

type StoredMerch = {
  id: string
  product_category_id: string
  nav_label: string | null
  show_in_nav: boolean
  show_in_home_tiles: boolean
  nav_rank: number
  tile_image_url: string | null
  mega_image_url: string | null
  accent_tint: string | null
  mega_cta_url: string | null
  sections?: StoredSection[]
}

type PublishedProductProjection = {
  id: string
  categories?: { id: string }[]
  brand?: { id?: string } | null
  attribute_values?: {
    id: string
    value: string
    attribute?: { id?: string; handle?: string } | null
  }[]
}

/**
 * Resolves the complete storefront navigation payload for a seller:
 * - Resolved UI feature flags (`features`)
 * - Ordered top-level categories with visuals, subcategories, and mega-menu sections
 *   (both `curated` and `auto` modes)
 * - Featured active brands (`featured_brands`)
 */
export async function resolveSellerNavigation(
  container: MedusaContainer,
  sellerId: string,
  options?: { bypassCache?: boolean }
): Promise<StoreNavigationResponse> {
  if (!options?.bypassCache) {
    const cached = getCachedSellerNavigation(sellerId)
    if (cached) {
      return cached
    }
  }

  const profileService = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const brandService = container.resolve<BrandModuleService>(
    MercurModules.BRAND
  )
  const navService = container.resolve<StorefrontNavModuleService>(
    MercurModules.STOREFRONT_NAV
  )

  const [
    [profile],
    categories,
    merchandisingsRaw,
    activeBrands,
    sellerAttributes,
  ] = await Promise.all([
    profileService.listStoreProfiles({ seller_id: sellerId }, { take: 1 }),
    listSellerActiveCategories(container, sellerId),
    navService.listSellerMerchandisingWithSections(sellerId),
    brandService.listBrands(
      { seller_id: sellerId, is_active: true },
      { take: null, order: { rank: "ASC", name: "ASC" } }
    ),
    listAttributesForSeller(container, sellerId),
  ])

  const { features } = resolveStoreFeatures(
    profile?.industry,
    profile?.feature_overrides
  )

  const categoryById = new Map<string, SellerCategoryNode>()
  const childrenByParent = new Map<string, SellerCategoryNode[]>()
  for (const cat of categories) {
    categoryById.set(cat.id, cat)
    if (cat.parent_category_id) {
      const arr = childrenByParent.get(cat.parent_category_id) ?? []
      arr.push(cat)
      childrenByParent.set(cat.parent_category_id, arr)
    }
  }

  const merchByCategoryId = new Map<string, StoredMerch>()
  for (const m of merchandisingsRaw as unknown as StoredMerch[]) {
    merchByCategoryId.set(m.product_category_id, m)
  }

  const brandById = new Map(activeBrands.map((b) => [b.id, b]))

  const attrByHandle = new Map<string, ResolvedSellerAttribute>()
  const possibleValueById = new Map<
    string,
    { attr: ResolvedSellerAttribute; pv: ResolvedAttributePossibleValue }
  >()
  for (const attr of sellerAttributes) {
    attrByHandle.set(attr.handle.toLowerCase(), attr)
    for (const pv of attr.possible_values) {
      possibleValueById.set(pv.id, { attr, pv })
    }
  }

  const topCategories = categories.filter(
    (c) => !c.parent_category_id || !categoryById.has(c.parent_category_id)
  )

  // Check if any active section needs auto-derived product aggregation so we
  // only query published products when actually required.
  let needsAutoProductData = false
  for (const cat of topCategories) {
    const merch = merchByCategoryId.get(cat.id)
    if (!merch?.sections?.length) continue
    for (const sec of merch.sections) {
      if (
        sec.is_active &&
        sec.mode === MegaMenuMode.AUTO &&
        (sec.source_type === MegaMenuSourceType.BRANDS ||
          sec.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES)
      ) {
        needsAutoProductData = true
        break
      }
    }
    if (needsAutoProductData) break
  }

  let publishedProducts: PublishedProductProjection[] = []
  if (needsAutoProductData) {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: sellerLinks } = await query.graph({
      entity: "product_seller",
      fields: ["product_id"],
      filters: { seller_id: sellerId },
    })
    const sellerProductIds = (
      sellerLinks as { product_id: string }[]
    ).map((l) => l.product_id)

    if (sellerProductIds.length) {
      const { data: prods } = await query.graph({
        entity: "product",
        fields: [
          "id",
          "categories.id",
          "brand.id",
          "attribute_values.id",
          "attribute_values.value",
          "attribute_values.attribute.id",
          "attribute_values.attribute.handle",
        ],
        filters: {
          id: sellerProductIds,
          status: ProductStatus.PUBLISHED,
        },
      })
      publishedProducts = prods as PublishedProductProjection[]
    }
  }

  const resolvedCategories: ResolvedNavCategory[] = topCategories
    .map((cat) => {
      const merch = merchByCategoryId.get(cat.id)
      const directChildren = (childrenByParent.get(cat.id) ?? []).sort(
        (a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.name.localeCompare(b.name)
      )

      const subcategories: ResolvedNavSubcategory[] = directChildren.map(
        (child) => ({
          id: child.id,
          handle: child.handle,
          name: child.name,
          rank: child.rank ?? 0,
        })
      )

      const descendantIds = new Set(
        expandCategoryDescendantsFromList([cat.id], categories)
      )

      const rawSections = (merch?.sections ?? [])
        .filter((s) => s.is_active)
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))

      let sections: ResolvedMegaMenuSection[] = []

      if (rawSections.length > 0) {
        sections = rawSections.map((sec) => {
          const sourceType = sec.source_type as MegaMenuSourceType
          const mode = sec.mode as MegaMenuMode
          const maxItems = Math.max(1, sec.max_items || 8)
          const sortedItems = [...(sec.items ?? [])].sort(
            (a, b) => (a.rank ?? 0) - (b.rank ?? 0)
          )

          let items: ResolvedMegaMenuItem[] = []

          if (sourceType === MegaMenuSourceType.SUBCATEGORIES) {
            if (mode === MegaMenuMode.AUTO) {
              items = subcategories.slice(0, maxItems).map((sub) => ({
                id: sub.id,
                type: MegaMenuTargetType.CATEGORY,
                handle: sub.handle,
                label: sub.name,
                href: null,
              }))
            } else {
              for (const item of sortedItems) {
                if (item.target_type === MegaMenuTargetType.URL) {
                  if (!item.href_override) continue
                  items.push({
                    id: item.id,
                    type: MegaMenuTargetType.URL,
                    handle: null,
                    label: item.label_override || item.href_override,
                    href: item.href_override,
                  })
                  continue
                }
                if (!item.target_id) continue
                const targetCat = categoryById.get(item.target_id)
                if (!targetCat) continue
                items.push({
                  id: targetCat.id,
                  type: MegaMenuTargetType.CATEGORY,
                  handle: targetCat.handle,
                  label: item.label_override || targetCat.name,
                  href: item.href_override ?? null,
                })
              }
            }
          } else if (sourceType === MegaMenuSourceType.BRANDS) {
            if (mode === MegaMenuMode.AUTO) {
              const counts = new Map<string, number>()
              for (const p of publishedProducts) {
                const inCat = (p.categories ?? []).some((c) =>
                  descendantIds.has(c.id)
                )
                if (!inCat || !p.brand?.id || !brandById.has(p.brand.id)) {
                  continue
                }
                counts.set(p.brand.id, (counts.get(p.brand.id) ?? 0) + 1)
              }
              items = Array.from(counts.entries())
                .sort((a, b) => {
                  if (b[1] !== a[1]) return b[1] - a[1]
                  const ba = brandById.get(a[0])!
                  const bb = brandById.get(b[0])!
                  return (ba.rank ?? 0) - (bb.rank ?? 0) || ba.name.localeCompare(bb.name)
                })
                .slice(0, maxItems)
                .map(([brandId]) => {
                  const b = brandById.get(brandId)!
                  return {
                    id: b.id,
                    type: MegaMenuTargetType.BRAND,
                    handle: b.handle,
                    label: b.name,
                    logo_url: b.logo_url ?? null,
                    href: null,
                  }
                })
            } else {
              for (const item of sortedItems) {
                if (!item.target_id) continue
                const b = brandById.get(item.target_id)
                if (!b) continue
                items.push({
                  id: b.id,
                  type: MegaMenuTargetType.BRAND,
                  handle: b.handle,
                  label: item.label_override || b.name,
                  logo_url: b.logo_url ?? null,
                  href: item.href_override ?? null,
                })
              }
            }
          } else if (sourceType === MegaMenuSourceType.ATTRIBUTE_VALUES) {
            if (mode === MegaMenuMode.AUTO) {
              const targetAttrHandle = (sec.attribute_handle ?? "").toLowerCase()
              const attr = targetAttrHandle
                ? attrByHandle.get(targetAttrHandle)
                : undefined
              if (attr) {
                const pvByLowerValue = new Map(
                  attr.possible_values.map((pv) => [pv.value.toLowerCase(), pv])
                )
                const counts = new Map<string, number>()
                for (const p of publishedProducts) {
                  const inCat = (p.categories ?? []).some((c) =>
                    descendantIds.has(c.id)
                  )
                  if (!inCat) continue
                  for (const av of p.attribute_values ?? []) {
                    if (
                      av.attribute?.id !== attr.id &&
                      av.attribute?.handle?.toLowerCase() !== targetAttrHandle
                    ) {
                      continue
                    }
                    const pv = pvByLowerValue.get(av.value.toLowerCase())
                    if (!pv) continue
                    counts.set(pv.id, (counts.get(pv.id) ?? 0) + 1)
                  }
                }
                items = Array.from(counts.entries())
                  .sort((a, b) => {
                    if (b[1] !== a[1]) return b[1] - a[1]
                    const pa = possibleValueById.get(a[0])!.pv
                    const pb = possibleValueById.get(b[0])!.pv
                    return pa.rank - pb.rank || pa.value.localeCompare(pb.value)
                  })
                  .slice(0, maxItems)
                  .map(([pvId]) => {
                    const pv = possibleValueById.get(pvId)!.pv
                    return {
                      id: pv.id,
                      type: MegaMenuTargetType.ATTRIBUTE_VALUE,
                      handle: pv.handle,
                      label: pv.value,
                      icon: pv.icon,
                      href: null,
                    }
                  })
              }
            } else {
              for (const item of sortedItems) {
                if (!item.target_id) continue
                const match = possibleValueById.get(item.target_id)
                if (!match) continue
                items.push({
                  id: match.pv.id,
                  type: MegaMenuTargetType.ATTRIBUTE_VALUE,
                  handle: match.pv.handle,
                  label: item.label_override || match.pv.value,
                  icon: match.pv.icon,
                  href: item.href_override ?? null,
                })
              }
            }
          } else if (sourceType === MegaMenuSourceType.CUSTOM_LINKS) {
            for (const item of sortedItems) {
              if (!item.href_override) continue
              items.push({
                id: item.id,
                type: MegaMenuTargetType.URL,
                handle: null,
                label: item.label_override || item.href_override,
                href: item.href_override,
              })
            }
          }

          return {
            id: sec.id,
            title: sec.title,
            source_type: sourceType,
            attribute_handle: sec.attribute_handle ?? null,
            mode,
            show_view_all: Boolean(sec.show_view_all),
            items,
          }
        })
      } else if (subcategories.length > 0) {
        // Zero-config fallback: render subcategories under "Shop by type" automatically.
        sections = [
          {
            id: null,
            title: "Shop by type",
            source_type: MegaMenuSourceType.SUBCATEGORIES,
            attribute_handle: null,
            mode: MegaMenuMode.AUTO,
            show_view_all: true,
            items: subcategories.map((sub) => ({
              id: sub.id,
              type: MegaMenuTargetType.CATEGORY,
              handle: sub.handle,
              label: sub.name,
              href: null,
            })),
          },
        ]
      }

      return {
        id: cat.id,
        handle: cat.handle,
        name: cat.name,
        nav_label: merch?.nav_label || cat.name,
        nav_rank: merch?.nav_rank ?? cat.rank ?? 0,
        show_in_nav: merch ? Boolean(merch.show_in_nav) : true,
        show_in_home_tiles: merch ? Boolean(merch.show_in_home_tiles) : true,
        tile_image_url: merch?.tile_image_url ?? null,
        mega_image_url: merch?.mega_image_url ?? null,
        accent_tint: merch?.accent_tint ?? null,
        mega_cta_url: merch?.mega_cta_url ?? null,
        subcategories,
        sections,
      }
    })
    .sort((a, b) => a.nav_rank - b.nav_rank || a.name.localeCompare(b.name))

  const featuredBrands: ResolvedFeaturedBrand[] = activeBrands
    .filter((b) => b.is_featured)
    .map((b) => ({
      id: b.id,
      handle: b.handle,
      name: b.name,
      logo_url: b.logo_url ?? null,
      rank: b.rank ?? 0,
    }))

  const payload: StoreNavigationResponse = {
    features,
    categories: resolvedCategories,
    featured_brands: featuredBrands,
  }

  if (!options?.bypassCache) {
    setCachedSellerNavigation(sellerId, payload)
  }

  return payload
}
