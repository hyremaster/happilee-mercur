import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
  QueryContext,
} from "@medusajs/framework/utils"
import {
  MercurModules,
  ProductRailQueryDescriptor,
  ProductRailSectionConfig,
  ProductRailSort,
  ProductRailSource,
  ResolvedStorefrontSection,
  StorefrontPageResponse,
  StorefrontSectionType,
} from "@mercurjs/types"

import { resolveVariantAvailability } from "../../../api/store/sellers/[id]/products/variant-availability"
import { BrandModuleService } from "../../../modules/brand"
import { StorefrontNavModuleService } from "../../../modules/storefront-nav"
import { toPublicCategoryUrl } from "../../marketplace-profile/utils/store-category-handles"
import { applyStoreHandles } from "../../marketplace-profile/utils/store-product-handles"
import { resolveSaleRules } from "../../sale-rules/utils/sale-rules"
import {
  expandCategoryDescendantsFromList,
  listSellerActiveCategories,
} from "./category-tree"
import {
  buildPageCacheKey,
  getCachedPageSections,
  setCachedPageSections,
} from "./page-cache"
import { listAttributesForSeller } from "./seller-attributes"

type StoredSectionRow = {
  id: string
  seller_id: string
  page_slug: string
  type: StorefrontSectionType
  title: string | null
  subtitle: string | null
  see_all_url: string | null
  config: Record<string, unknown> | null
  rank: number
  is_active: boolean
  starts_at: Date | string | null
  ends_at: Date | string | null
}

type HydratedProduct = {
  id: string
  title: string
  description: string | null
  handle: string
  status: string
  thumbnail: string | null
  created_at?: Date | string
  variants?: {
    id: string
    calculated_price?: {
      calculated_amount?: number | string | null
      original_amount?: number | string | null
    } | null
    prices?: { amount?: number | string | null; currency_code?: string | null }[]
    [key: string]: unknown
  }[]
  brand?: {
    id: string
    name: string
    handle: string
    logo_url: string | null
    is_active?: boolean
  } | null
  metadata?: Record<string, unknown> | null
  sale_rules?: unknown
  [key: string]: unknown
}

function toTimestampMs(value: Date | string | null | undefined): number | null {
  if (!value) return null
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}

function lowestVariantPrice(product: HydratedProduct): number {
  let minCalc = Number.POSITIVE_INFINITY
  let min = Number.POSITIVE_INFINITY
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
      if (Number.isFinite(amt) && amt >= 0 && amt < min) {
        min = amt
      }
    }
  }
  return Number.isFinite(minCalc) ? minCalc : min
}

function maxDiscountRatio(product: HydratedProduct): number {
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
    const amounts = (variant.prices ?? [])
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

function sortProducts(
  products: HydratedProduct[],
  sort: ProductRailSort | undefined
): HydratedProduct[] {
  if (!sort || sort === ProductRailSort.DEFAULT) {
    return products
  }
  const copy = [...products]
  if (sort === ProductRailSort.NEWEST) {
    copy.sort((a, b) => (toTimestampMs(b.created_at) ?? 0) - (toTimestampMs(a.created_at) ?? 0))
  } else if (sort === ProductRailSort.PRICE_ASC) {
    copy.sort((a, b) => lowestVariantPrice(a) - lowestVariantPrice(b))
  } else if (sort === ProductRailSort.PRICE_DESC) {
    copy.sort((a, b) => {
      const pa = lowestVariantPrice(a)
      const pb = lowestVariantPrice(b)
      const normA = Number.isFinite(pa) ? pa : -1
      const normB = Number.isFinite(pb) ? pb : -1
      return normB - normA
    })
  } else if (sort === ProductRailSort.DISCOUNT) {
    copy.sort((a, b) => {
      const diff = maxDiscountRatio(b) - maxDiscountRatio(a)
      if (diff !== 0) return diff
      return (toTimestampMs(b.created_at) ?? 0) - (toTimestampMs(a.created_at) ?? 0)
    })
  }
  return copy
}

function buildRailQueryDescriptor(
  config: ProductRailSectionConfig
): ProductRailQueryDescriptor {
  const limit = Math.max(1, Math.min(50, Number(config.limit) || 12))
  const desc: ProductRailQueryDescriptor = {
    source: config.source,
    limit,
  }
  if (config.sort && config.sort !== ProductRailSort.DEFAULT) {
    desc.sort = config.sort
  }
  if (config.category_id) desc.category_id = config.category_id
  if (config.collection_id) desc.collection_id = config.collection_id
  if (config.tag_id) desc.tag_id = config.tag_id
  if (config.brand_id) desc.brand_id = config.brand_id
  if (config.attribute_handle && config.attribute_value) {
    desc.attribute = {
      [config.attribute_handle.trim().toLowerCase()]: config.attribute_value,
    }
  }
  if (config.source === ProductRailSource.MANUAL && config.product_ids?.length) {
    desc.product_ids = config.product_ids
  }
  return desc
}

async function hydrateProductBatch(
  container: MedusaContainer,
  productIds: string[],
  options: {
    salesChannelIds: string[]
    locationId: string | null
  }
): Promise<Map<string, HydratedProduct>> {
  const result = new Map<string, HydratedProduct>()
  if (!productIds.length) {
    return result
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "subtitle",
      "description",
      "handle",
      "status",
      "thumbnail",
      "images.*",
      "tags.id",
      "tags.value",
      "options.*",
      "options.values.*",
      "variants.*",
      "variants.prices.*",
      "variants.calculated_price.*",
      "variants.options.*",
      "variants.variant_availability.is_available",
      "variants.variant_availability.unavailable_until",
      "brand.id",
      "brand.name",
      "brand.handle",
      "brand.logo_url",
      "brand.is_active",
      "metadata",
      "collection_id",
      "type_id",
      "created_at",
      "updated_at",
    ],
    filters: {
      id: productIds,
      status: ProductStatus.PUBLISHED,
    },
    context: {
      variants: {
        calculated_price: QueryContext({ currency_code: "inr" }),
      },
    },
  })

  if (!products.length) {
    return result
  }

  await applyStoreHandles(container, products)
  await resolveVariantAvailability(
    query,
    products,
    options.salesChannelIds,
    {
      locationId: options.locationId,
      inventory: container.resolve(Modules.INVENTORY),
      container,
    }
  )

  for (const product of products as HydratedProduct[]) {
    product.sale_rules = resolveSaleRules(product.metadata).effective
    delete product.metadata
    if (product.brand && product.brand.is_active === false) {
      product.brand = null
    } else if (product.brand) {
      product.brand = {
        id: product.brand.id,
        name: product.brand.name,
        handle: product.brand.handle,
        logo_url: product.brand.logo_url ?? null,
      }
    }
    result.set(product.id, product)
  }

  return result
}

async function resolveBuyAgainProductIds(
  container: MedusaContainer,
  sellerId: string,
  customerId: string,
  limit: number
): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: sellerOrderLinks } = await query.graph({
    entity: "order_seller",
    fields: ["order_id"],
    filters: { seller_id: sellerId },
  })
  const sellerOrderIds = (
    sellerOrderLinks as { order_id: string }[]
  ).map((l) => l.order_id)
  if (!sellerOrderIds.length) {
    return []
  }

  const { data: orders } = await query.graph({
    entity: "order",
    fields: ["id", "status", "created_at", "items.product_id"],
    filters: {
      id: sellerOrderIds,
      customer_id: customerId,
    },
  })

  const sortedOrders = (
    orders as {
      id: string
      status?: string
      created_at?: Date | string
      items?: { product_id?: string | null }[]
    }[]
  )
    .filter((o) => o.status !== "canceled")
    .sort(
      (a, b) =>
        (toTimestampMs(b.created_at) ?? 0) - (toTimestampMs(a.created_at) ?? 0)
    )

  const seen = new Set<string>()
  const productIds: string[] = []
  for (const order of sortedOrders) {
    for (const item of order.items ?? []) {
      const pid = item.product_id
      if (pid && !seen.has(pid)) {
        seen.add(pid)
        productIds.push(pid)
        if (productIds.length >= limit * 2) {
          return productIds
        }
      }
    }
  }
  return productIds
}

export type ResolveStorefrontPageOptions = {
  locationId?: string | null
  salesChannelIds?: string[]
  hydrate?: boolean
  customerId?: string | null
  bypassCache?: boolean
}

/**
 * Resolves a store's dynamic page (e.g. `home`) into ordered sections.
 *
 * - Default `hydrate = true`: single-call response with batched product/branch
 *   availability hydration across all rails.
 * - `hydrate = false`: layout + ready-to-call `query` descriptors for lazy rails.
 * - Personalized `buy_again` rails are ALWAYS resolved outside the shared cache.
 */
export async function resolveStorefrontPage(
  container: MedusaContainer,
  sellerId: string,
  pageSlug: string,
  options?: ResolveStorefrontPageOptions
): Promise<StorefrontPageResponse> {
  const normalizedSlug = pageSlug.trim().toLowerCase()
  const hydrate = options?.hydrate !== false
  const locationId = options?.locationId ?? null
  const salesChannelIds = options?.salesChannelIds ?? []
  const customerId = options?.customerId ?? null
  const cacheKey = buildPageCacheKey(sellerId, normalizedSlug, locationId, hydrate)

  let baseSections = !options?.bypassCache
    ? getCachedPageSections(cacheKey)
    : null

  if (!baseSections) {
    const nowMs = Date.now()
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    const allRows = (await navService.listSellerPageSections(
      sellerId,
      normalizedSlug
    )) as unknown as StoredSectionRow[]

    let earliestTransitionMs: number | null = null
    const activeRows: StoredSectionRow[] = []

    for (const row of allRows) {
      if (!row.is_active) continue
      const startsMs = toTimestampMs(row.starts_at)
      const endsMs = toTimestampMs(row.ends_at)
      if (startsMs && startsMs > nowMs) {
        if (earliestTransitionMs === null || startsMs < earliestTransitionMs) {
          earliestTransitionMs = startsMs
        }
        continue
      }
      if (endsMs && endsMs < nowMs) {
        continue
      }
      if (endsMs && endsMs > nowMs) {
        if (earliestTransitionMs === null || endsMs < earliestTransitionMs) {
          earliestTransitionMs = endsMs
        }
      }
      activeRows.push(row)
    }

    const needsCategories = activeRows.some(
      (r) =>
        r.type === StorefrontSectionType.CATEGORY_TILES ||
        (hydrate &&
          r.type === StorefrontSectionType.PRODUCT_RAIL &&
          Boolean((r.config as ProductRailSectionConfig | null)?.category_id))
    )
    const needsBrands = activeRows.some(
      (r) => r.type === StorefrontSectionType.BRAND_STRIP
    )
    const needsAttributes = activeRows.some(
      (r) =>
        r.type === StorefrontSectionType.ATTRIBUTE_TILES ||
        (hydrate &&
          r.type === StorefrontSectionType.PRODUCT_RAIL &&
          (r.config as ProductRailSectionConfig | null)?.source ===
            ProductRailSource.ATTRIBUTE)
    )
    const nonPersonalizedProductRails = hydrate
      ? activeRows.filter(
          (r) =>
            r.type === StorefrontSectionType.PRODUCT_RAIL &&
            (r.config as ProductRailSectionConfig | null)?.source !==
              ProductRailSource.BUY_AGAIN
        )
      : []

    const [categories, merchandisings, activeBrands, sellerAttributes] =
      await Promise.all([
        needsCategories
          ? listSellerActiveCategories(container, sellerId)
          : Promise.resolve([]),
        needsCategories
          ? navService.listSellerMerchandisingWithSections(sellerId)
          : Promise.resolve([]),
        needsBrands
          ? container
              .resolve<BrandModuleService>(MercurModules.BRAND)
              .listBrands(
                { seller_id: sellerId, is_active: true },
                { take: null, order: { rank: "ASC", name: "ASC" } }
              )
          : Promise.resolve([]),
        needsAttributes
          ? listAttributesForSeller(container, sellerId)
          : Promise.resolve([]),
      ])

    const merchByCategoryId = new Map(
      (
        merchandisings as unknown as {
          product_category_id: string
          nav_label: string | null
          show_in_home_tiles: boolean
          nav_rank: number
          tile_image_url: string | null
          accent_tint: string | null
        }[]
      ).map((m) => [m.product_category_id, m])
    )

    // Pre-collect candidate product IDs per rail, then hydrate all in ONE batch.
    const railCandidateIds = new Map<string, string[]>()
    const allProductIdsToHydrate = new Set<string>()

    if (nonPersonalizedProductRails.length) {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: sellerProdLinks } = await query.graph({
        entity: "product_seller",
        fields: ["product_id"],
        filters: { seller_id: sellerId },
      })
      const sellerProductIds = (
        sellerProdLinks as { product_id: string }[]
      ).map((l) => l.product_id)
      const sellerProductSet = new Set(sellerProductIds)

      if (sellerProductIds.length) {
        const attrByHandle = new Map(
          sellerAttributes.map((a) => [a.handle.toLowerCase(), a])
        )

        const resolvedPerRail = await Promise.all(
          nonPersonalizedProductRails.map(async (row) => {
            const cfg = (row.config ?? {}) as unknown as ProductRailSectionConfig
            const limit = Math.max(1, Math.min(50, Number(cfg.limit) || 12))
            let candidateIds = [...sellerProductIds]

            if (cfg.source === ProductRailSource.MANUAL) {
              const pinned = (cfg.product_ids ?? []).filter((id) =>
                sellerProductSet.has(id)
              )
              return { sectionId: row.id, ids: pinned.slice(0, limit) }
            }

            if (cfg.brand_id) {
              const { data: bLinks } = await query.graph({
                entity: "product_brand",
                fields: ["product_id"],
                filters: { brand_id: cfg.brand_id },
              })
              const bSet = new Set(
                (bLinks as { product_id: string }[]).map((l) => l.product_id)
              )
              candidateIds = candidateIds.filter((id) => bSet.has(id))
            }

            if (
              cfg.source === ProductRailSource.ATTRIBUTE &&
              cfg.attribute_handle &&
              cfg.attribute_value
            ) {
              const attr = attrByHandle.get(
                cfg.attribute_handle.trim().toLowerCase()
              )
              if (!attr) {
                return { sectionId: row.id, ids: [] as string[] }
              }
              const term = cfg.attribute_value.trim().toLowerCase()
              const matchedPv = attr.possible_values.find(
                (pv) =>
                  pv.handle.toLowerCase() === term ||
                  pv.value.toLowerCase() === term ||
                  pv.id.toLowerCase() === term
              )
              const targetValue = matchedPv?.value ?? cfg.attribute_value
              const { data: attrVals } = await query.graph({
                entity: "attribute_value",
                fields: ["id"],
                filters: { attribute_id: attr.id, value: targetValue },
              })
              const avIds = (attrVals as { id: string }[]).map((v) => v.id)
              if (!avIds.length) {
                return { sectionId: row.id, ids: [] as string[] }
              }
              const { data: paLinks } = await query.graph({
                entity: "product_attribute_value",
                fields: ["product_id"],
                filters: { attribute_value_id: avIds },
              })
              const paSet = new Set(
                (paLinks as { product_id: string }[]).map((l) => l.product_id)
              )
              candidateIds = candidateIds.filter((id) => paSet.has(id))
            }

            if (!candidateIds.length) {
              return { sectionId: row.id, ids: [] as string[] }
            }

            const productFilters: Record<string, unknown> = {
              id: candidateIds,
              status: ProductStatus.PUBLISHED,
            }
            if (cfg.category_id) {
              productFilters.categories = {
                id: expandCategoryDescendantsFromList(
                  [cfg.category_id],
                  categories
                ),
              }
            }
            if (cfg.collection_id) {
              productFilters.collection_id = cfg.collection_id
            }
            if (cfg.tag_id) {
              productFilters.tags = { id: [cfg.tag_id] }
            }

            const { data: matchedProds } = await query.graph({
              entity: "product",
              fields: ["id", "created_at"],
              filters: productFilters,
            })

            const matchedIds = (
              matchedProds as { id: string; created_at?: Date | string }[]
            )
              .sort(
                (a, b) =>
                  (toTimestampMs(b.created_at) ?? 0) -
                  (toTimestampMs(a.created_at) ?? 0)
              )
              .map((p) => p.id)

            // Keep enough candidates for post-hydration price/discount sorting.
            const cap =
              cfg.sort && cfg.sort !== ProductRailSort.DEFAULT
                ? Math.min(100, Math.max(limit * 3, 30))
                : limit
            return { sectionId: row.id, ids: matchedIds.slice(0, cap) }
          })
        )

        for (const entry of resolvedPerRail) {
          railCandidateIds.set(entry.sectionId, entry.ids)
          for (const id of entry.ids) {
            allProductIdsToHydrate.add(id)
          }
        }
      }
    }

    const hydratedProductsById = hydrate
      ? await hydrateProductBatch(
          container,
          Array.from(allProductIdsToHydrate),
          { salesChannelIds, locationId }
        )
      : new Map<string, HydratedProduct>()

    const assembled: ResolvedStorefrontSection[] = []

    for (const row of activeRows) {
      const rawCfg = (row.config ?? {}) as Record<string, unknown>
      const cfg: Record<string, unknown> =
        typeof rawCfg.cta_url === "string"
          ? { ...rawCfg, cta_url: toPublicCategoryUrl(sellerId, rawCfg.cta_url) }
          : rawCfg
      const base: ResolvedStorefrontSection = {
        id: row.id,
        type: row.type,
        title: row.title ?? null,
        subtitle: row.subtitle ?? null,
        see_all_url: toPublicCategoryUrl(sellerId, row.see_all_url ?? null),
        rank: row.rank,
        config: cfg,
      }

      if (
        row.type === StorefrontSectionType.HERO_BANNER ||
        row.type === StorefrontSectionType.PROMO_BANNER
      ) {
        assembled.push(base)
        continue
      }

      if (row.type === StorefrontSectionType.CATEGORY_TILES) {
        const limit = Math.max(1, Math.min(50, Number(cfg.limit) || 12))
        const pinnedIds = (cfg.category_ids as string[] | undefined) ?? []
        const onlyHomeTiles = cfg.only_home_tiles !== false
        const catById = new Map(categories.map((c) => [c.id, c]))

        let selected = pinnedIds.length
          ? pinnedIds
              .map((id) => catById.get(id))
              .filter((c): c is NonNullable<typeof c> => Boolean(c))
          : categories.filter((c) => {
              if (c.parent_category_id && catById.has(c.parent_category_id)) {
                return false
              }
              const merch = merchByCategoryId.get(c.id)
              return onlyHomeTiles
                ? merch
                  ? merch.show_in_home_tiles
                  : true
                : true
            })

        if (!pinnedIds.length) {
          selected = [...selected].sort((a, b) => {
            const ra = merchByCategoryId.get(a.id)?.nav_rank ?? a.rank ?? 0
            const rb = merchByCategoryId.get(b.id)?.nav_rank ?? b.rank ?? 0
            return ra - rb || a.name.localeCompare(b.name)
          })
        }

        const tiles = selected.slice(0, limit).map((cat) => {
          const merch = merchByCategoryId.get(cat.id)
          return {
            id: cat.id,
            handle: cat.handle,
            name: cat.name,
            nav_label: merch?.nav_label || cat.name,
            tile_image_url: merch?.tile_image_url ?? null,
            accent_tint: merch?.accent_tint ?? null,
          }
        })

        if (tiles.length > 0 || !hydrate) {
          assembled.push({ ...base, items: tiles })
        }
        continue
      }

      if (row.type === StorefrontSectionType.ATTRIBUTE_TILES) {
        const attrHandle = String(cfg.attribute_handle ?? "")
          .trim()
          .toLowerCase()
        const limit = Math.max(1, Math.min(50, Number(cfg.limit) || 12))
        const pinnedPvIds = (cfg.possible_value_ids as string[] | undefined) ?? []
        const attr = sellerAttributes.find(
          (a) => a.handle.toLowerCase() === attrHandle
        )
        if (!attr) continue

        const pvById = new Map(attr.possible_values.map((pv) => [pv.id, pv]))
        const values = pinnedPvIds.length
          ? pinnedPvIds
              .map((id) => pvById.get(id))
              .filter((pv): pv is NonNullable<typeof pv> => Boolean(pv))
          : attr.possible_values

        const tiles = values.slice(0, limit).map((pv) => ({
          id: pv.id,
          value: pv.value,
          handle: pv.handle,
          icon: pv.icon,
        }))
        if (tiles.length > 0 || !hydrate) {
          assembled.push({ ...base, items: tiles })
        }
        continue
      }

      if (row.type === StorefrontSectionType.BRAND_STRIP) {
        const limit = Math.max(1, Math.min(50, Number(cfg.limit) || 12))
        const pinnedIds = (cfg.brand_ids as string[] | undefined) ?? []
        const featuredOnly = cfg.featured_only !== false
        const brandById = new Map(activeBrands.map((b) => [b.id, b]))

        const selected = pinnedIds.length
          ? pinnedIds
              .map((id) => brandById.get(id))
              .filter((b): b is NonNullable<typeof b> => Boolean(b))
          : activeBrands.filter((b) => (featuredOnly ? b.is_featured : true))

        const items = selected.slice(0, limit).map((b) => ({
          id: b.id,
          handle: b.handle,
          name: b.name,
          logo_url: b.logo_url ?? null,
          rank: b.rank ?? 0,
        }))
        if (items.length > 0 || !hydrate) {
          assembled.push({ ...base, items })
        }
        continue
      }

      if (row.type === StorefrontSectionType.PRODUCT_RAIL) {
        const railCfg = cfg as unknown as ProductRailSectionConfig
        const queryDesc = buildRailQueryDescriptor(railCfg)

        // Leave personalized buy_again as an unhydrated placeholder in shared cache.
        if (railCfg.source === ProductRailSource.BUY_AGAIN) {
          assembled.push({ ...base, query: queryDesc })
          continue
        }

        if (!hydrate) {
          assembled.push({ ...base, query: queryDesc })
          continue
        }

        const candidateIds = railCandidateIds.get(row.id) ?? []
        const hydrated = candidateIds
          .map((id) => hydratedProductsById.get(id))
          .filter((p): p is HydratedProduct => Boolean(p))
        const sorted = sortProducts(hydrated, railCfg.sort).slice(
          0,
          queryDesc.limit
        )

        if (sorted.length > 0) {
          assembled.push({
            ...base,
            query: queryDesc,
            items: sorted,
          })
        }
      }
    }

    baseSections = assembled
    if (!options?.bypassCache) {
      setCachedPageSections(cacheKey, baseSections, earliestTransitionMs)
    }
  }

  // Resolve personalized `buy_again` sections OUTSIDE the shared cache.
  const finalSections: ResolvedStorefrontSection[] = []
  const hasBuyAgain = baseSections.some(
    (s) =>
      s.type === StorefrontSectionType.PRODUCT_RAIL &&
      s.query?.source === ProductRailSource.BUY_AGAIN
  )

  let buyAgainProducts: HydratedProduct[] | null = null
  if (hasBuyAgain && hydrate && customerId) {
    const maxLimit = Math.max(
      ...baseSections
        .filter((s) => s.query?.source === ProductRailSource.BUY_AGAIN)
        .map((s) => s.query?.limit ?? 12)
    )
    const ids = await resolveBuyAgainProductIds(
      container,
      sellerId,
      customerId,
      maxLimit
    )
    const hydratedMap = await hydrateProductBatch(container, ids, {
      salesChannelIds,
      locationId,
    })
    buyAgainProducts = ids
      .map((id) => hydratedMap.get(id))
      .filter((p): p is HydratedProduct => Boolean(p))
  }

  for (const section of baseSections) {
    if (
      section.type === StorefrontSectionType.PRODUCT_RAIL &&
      section.query?.source === ProductRailSource.BUY_AGAIN
    ) {
      if (!customerId) {
        continue
      }
      if (!hydrate) {
        finalSections.push(section)
        continue
      }
      const items = (buyAgainProducts ?? []).slice(0, section.query.limit)
      if (items.length > 0) {
        finalSections.push({ ...section, items })
      }
      continue
    }
    finalSections.push(section)
  }

  return {
    page_slug: normalizedSlug,
    hydrated: hydrate,
    sections: finalSections,
  }
}
