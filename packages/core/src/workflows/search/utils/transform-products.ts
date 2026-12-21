import { IInventoryService, MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
  QueryContext,
} from "@medusajs/framework/utils"
import {
  MercurModules,
  SearchBranchStockDocument,
  SearchProductDocument,
  SearchStockState,
  SearchSuggestionEntityDocument,
  SellerStatus,
} from "@mercurjs/types"

import type { BrandModuleService } from "../../../modules/brand"
import type { SearchModuleService } from "../../../modules/search"
import { computeSynonymTerms } from "../../../modules/search/utils/text"
import {
  isVariantAvailable,
  VariantAvailabilityState,
} from "../../../modules/variant-availability/utils/is-variant-available"
import { listSellerBranchIds } from "../../marketplace-profile/utils/branch-serviceability"
import { toPublicCategoryHandle } from "../../marketplace-profile/utils/store-category-handles"
import { applyStoreHandles } from "../../marketplace-profile/utils/store-product-handles"
import { LOW_STOCK_THRESHOLD } from "../../../api/store/sellers/[id]/products/variant-availability"
import { branchKey, listBranchUnavailable } from "../../../modules/variant-availability/utils/branch-availability"

const PRODUCT_INDEX_FIELDS = [
  "id",
  "title",
  "subtitle",
  "description",
  "handle",
  "status",
  "thumbnail",
  "metadata",
  "created_at",
  "seller.id",
  "seller.handle",
  "seller.status",
  "brand.id",
  "brand.name",
  "brand.handle",
  "brand.is_active",
  "categories.id",
  "categories.name",
  "categories.handle",
  "collection.id",
  "collection.title",
  "tags.value",
  "attribute_values.value",
  "attribute_values.attribute.name",
  "attribute_values.attribute.handle",
  "variants.id",
  "variants.title",
  "variants.sku",
  "variants.barcode",
  "variants.manage_inventory",
  "variants.allow_backorder",
  "variants.prices.amount",
  "variants.prices.currency_code",
  "variants.calculated_price.*",
  "variants.variant_availability.is_available",
  "variants.variant_availability.unavailable_until",
  "variants.inventory_items.inventory_item_id",
  "variants.inventory_items.required_quantity",
]

type RawProductRow = {
  id: string
  title?: string | null
  subtitle?: string | null
  description?: string | null
  handle?: string | null
  status?: string | null
  thumbnail?: string | null
  metadata?: Record<string, unknown> | null
  created_at?: string | Date | null
  seller?: {
    id?: string | null
    handle?: string | null
    status?: string | null
  } | null
  brand?: {
    id?: string | null
    name?: string | null
    handle?: string | null
    is_active?: boolean | null
  } | null
  categories?: {
    id?: string | null
    name?: string | null
    handle?: string | null
  }[] | null
  collection?: {
    id?: string | null
    title?: string | null
  } | null
  tags?: { value?: string | null }[] | null
  attribute_values?: {
    value?: string | null
    attribute?: { name?: string | null; handle?: string | null } | null
  }[] | null
  variants?: {
    id: string
    title?: string | null
    sku?: string | null
    barcode?: string | null
    manage_inventory?: boolean | null
    allow_backorder?: boolean | null
    prices?: { amount?: number | string | null; currency_code?: string | null }[] | null
    calculated_price?: {
      calculated_amount?: number | string | null
      original_amount?: number | string | null
    } | null
    variant_availability?: (VariantAvailabilityState & Record<string, unknown>) | null
    inventory_items?: {
      inventory_item_id?: string | null
      required_quantity?: number | null
    }[] | null
  }[] | null
}

function asNonEmpty(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed.length ? trimmed : undefined
}

function asPositiveNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null
  }
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function extractAliases(metadata: Record<string, unknown> | null | undefined): string[] {
  if (!metadata || typeof metadata !== "object") {
    return []
  }
  const out = new Set<string>()
  const gf = metadata.gofrugal as Record<string, unknown> | undefined
  if (gf && typeof gf === "object") {
    for (const key of ["short_name", "alias", "alias_code"]) {
      const v = asNonEmpty(gf[key])
      if (v) out.add(v)
    }
  }
  const integration = metadata.integration as Record<string, unknown> | undefined
  if (integration && typeof integration === "object") {
    const rawSku = asNonEmpty(integration.sku)
    if (rawSku) out.add(rawSku)
  }
  return [...out]
}

function extractPricing(variants: RawProductRow["variants"]): {
  priceMin: number
  priceMax: number
  mrpMin: number | undefined
  discountPct: number
} | null {
  const salePrices: number[] = []
  const mrpPrices: number[] = []
  let discountPct = 0

  const track = (sale: number, mrp: number | null) => {
    salePrices.push(sale)
    if (mrp !== null && mrp > sale) {
      mrpPrices.push(mrp)
      // Discount per variant: the best real saving one variant offers.
      const pct = Math.round(((mrp - sale) / mrp) * 100)
      discountPct = Math.max(discountPct, Math.max(0, Math.min(99, pct)))
    }
  }

  for (const v of variants ?? []) {
    const calc = asPositiveNumber(v.calculated_price?.calculated_amount)
    const orig = asPositiveNumber(v.calculated_price?.original_amount)

    if (calc !== null) {
      track(calc, orig)
      continue
    }

    const inrPrices = (v.prices ?? [])
      .filter((p) => !p.currency_code || p.currency_code.toLowerCase() === "inr")
      .map((p) => asPositiveNumber(p.amount))
      .filter((n): n is number => n !== null)

    if (inrPrices.length) {
      const minV = Math.min(...inrPrices)
      const maxV = Math.max(...inrPrices)
      track(minV, maxV > minV ? maxV : null)
    }
  }

  // No sellable price: the product can't be bought, so it isn't indexed.
  if (!salePrices.length) {
    return null
  }

  return {
    priceMin: Math.min(...salePrices),
    priceMax: Math.max(...salePrices),
    mrpMin: mrpPrices.length ? Math.min(...mrpPrices) : undefined,
    discountPct,
  }
}

function toStockRank(state: SearchStockState): number {
  if (state === "in_stock") return 2
  if (state === "low_stock") return 1
  return 0
}

function unitsToState(units: number | null): SearchStockState {
  if (units === null || units > LOW_STOCK_THRESHOLD) {
    return "in_stock"
  }
  return units <= 0 ? "out_of_stock" : "low_stock"
}

function computeProductBranchStock(
  product: RawProductRow,
  sellerId: string,
  branchIds: string[],
  levelFreeByItemAndLoc: Map<string, number>,
  nowSec: number,
  switchedOff: Set<string> = new Set()
): { docs: SearchBranchStockDocument[]; hasAnyStock: boolean } {
  const variants = product.variants ?? []
  if (!variants.length) {
    return { docs: [], hasAnyStock: false }
  }

  // If no branch locations exist for this seller, determine stock from variant availability flags.
  if (!branchIds.length) {
    const anyAvailable = variants.some((v) =>
      isVariantAvailable(v.variant_availability ?? null)
    )
    return { docs: [], hasAnyStock: anyAvailable }
  }

  const docs: SearchBranchStockDocument[] = []
  let hasAnyStock = false

  for (const locationId of branchIds) {
    let bestRank = 0
    let bestState: SearchStockState = "out_of_stock"

    for (const variant of variants) {
      if (!isVariantAvailable(variant.variant_availability ?? null)) {
        continue
      }
      // Switched off by the store at this branch.
      if (switchedOff.has(branchKey(variant.id, locationId))) {
        continue
      }
      if (variant.manage_inventory === false || variant.allow_backorder === true) {
        bestRank = 2
        bestState = "in_stock"
        break
      }

      const invItems = (variant.inventory_items ?? []).filter(
        (item): item is { inventory_item_id: string; required_quantity?: number | null } =>
          typeof item.inventory_item_id === "string" && item.inventory_item_id.length > 0
      )

      if (!invItems.length) {
        bestRank = 2
        bestState = "in_stock"
        break
      }

      const units = Math.min(
        ...invItems.map((item) => {
          const free =
            levelFreeByItemAndLoc.get(`${item.inventory_item_id}__${locationId}`) ?? 0
          return Math.floor(free / Math.max(1, item.required_quantity ?? 1))
        })
      )
      const state = unitsToState(Math.max(0, units))
      const rank = toStockRank(state)
      if (rank > bestRank) {
        bestRank = rank
        bestState = state
      }
    }

    if (bestRank > 0) {
      hasAnyStock = true
    }

    docs.push({
      id: `${product.id}__${locationId}`,
      product_id: product.id,
      seller_id: sellerId,
      location_id: locationId,
      availability_rank: bestRank,
      stock_state: bestState,
      updated_at: nowSec,
    })
  }

  return { docs, hasAnyStock }
}

export async function partitionProductStatuses(
  container: MedusaContainer,
  productIds: string[]
): Promise<{ published: string[]; nonPublished: string[] }> {
  const uniqueIds = [...new Set(productIds.filter(Boolean))]
  if (!uniqueIds.length) {
    return { published: [], nonPublished: [] }
  }

  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "status"],
    filters: { id: uniqueIds },
  })
  const rows = data as unknown as { id: string; status?: string | null }[]
  const publishedSet = new Set(
    rows.filter((r) => r.status === ProductStatus.PUBLISHED).map((r) => r.id)
  )

  return {
    published: uniqueIds.filter((id) => publishedSet.has(id)),
    nonPublished: uniqueIds.filter((id) => !publishedSet.has(id)),
  }
}

export interface TransformedSearchProducts {
  productDocs: SearchProductDocument[]
  stockDocs: SearchBranchStockDocument[]
  /**
   * Requested ids that produced no document (not published, no store, no
   * price). Callers remove these from the index so stale copies don't linger.
   */
  skippedIds: string[]
}

export async function loadAndTransformSearchProducts(
  container: MedusaContainer,
  productIds: string[],
  options: { indexedAt?: number } = {}
): Promise<TransformedSearchProducts> {
  const uniqueIds = [...new Set(productIds.filter(Boolean))]
  if (!uniqueIds.length) {
    return { productDocs: [], stockDocs: [], skippedIds: [] }
  }

  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)

  const { data } = await query.graph({
    entity: "product",
    fields: PRODUCT_INDEX_FIELDS,
    filters: { id: uniqueIds, status: ProductStatus.PUBLISHED },
    context: {
      variants: {
        calculated_price: QueryContext({ currency_code: "inr" }),
      },
    },
  })

  const products = data as unknown as RawProductRow[]
  if (!products.length) {
    return { productDocs: [], stockDocs: [], skippedIds: uniqueIds }
  }

  await applyStoreHandles(
    container,
    products as unknown as Record<string, unknown>[]
  )

  // Load branch IDs per seller once.
  const sellerIds = [
    ...new Set(
      products
        .map((p) => p.seller?.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ]
  const branchIdsBySeller = new Map<string, string[]>()
  await Promise.all(
    sellerIds.map(async (sellerId) => {
      branchIdsBySeller.set(sellerId, await listSellerBranchIds(container, sellerId))
    })
  )

  // Each store's own synonyms, applied to its own documents only.
  const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
  const synonymGroupsBySeller = await search.listSynonymGroupsBySeller(sellerIds)

  // Batch-load all inventory levels for all variants across all relevant branches.
  const allInventoryItemIds = [
    ...new Set(
      products.flatMap((p) =>
        (p.variants ?? []).flatMap((v) =>
          (v.inventory_items ?? [])
            .map((ii) => ii.inventory_item_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0)
        )
      )
    ),
  ]
  const allBranchIds = [...new Set([...branchIdsBySeller.values()].flat())]

  const switchedOff = await listBranchUnavailable(
    container,
    products.flatMap((p) => (p.variants ?? []).map((v) => v.id).filter((id): id is string => !!id)),
    allBranchIds
  )
  const levelFreeByItemAndLoc = new Map<string, number>()
  if (allInventoryItemIds.length && allBranchIds.length) {
    const levels = await inventory.listInventoryLevels(
      {
        inventory_item_id: allInventoryItemIds,
        location_id: allBranchIds,
      },
      { take: null }
    )
    for (const level of levels) {
      const free = Number(level.stocked_quantity ?? 0) - Number(level.reserved_quantity ?? 0)
      levelFreeByItemAndLoc.set(
        `${level.inventory_item_id}__${level.location_id}`,
        Math.max(0, free)
      )
    }
  }

  const nowSec = options.indexedAt ?? Math.floor(Date.now() / 1000)
  const productDocs: SearchProductDocument[] = []
  const stockDocs: SearchBranchStockDocument[] = []

  for (const product of products) {
    const sellerId = asNonEmpty(product.seller?.id)
    if (!sellerId) {
      continue
    }
    const pricing = extractPricing(product.variants)
    if (!pricing) {
      continue
    }

    const sellerHandle = asNonEmpty(product.seller?.handle) ?? sellerId
    const sellerStatus = (asNonEmpty(product.seller?.status) ?? SellerStatus.OPEN).toLowerCase()

    // Extract structured attributes (pharmacy + generic attributes_kv).
    let attrBrand: string | undefined
    let form: string | undefined
    let therapeuticClass: string | undefined
    let genericCategory: string | undefined
    let composition: string | undefined
    let requiresPrescription = false
    const attributesKv = new Set<string>()

    for (const av of product.attribute_values ?? []) {
      const attrName = asNonEmpty(av.attribute?.name)
      const val = asNonEmpty(av.value)
      if (!attrName || !val) continue

      attributesKv.add(`${attrName}:${val}`)
      const key = attrName.toLowerCase()
      if (key === "brand" && !attrBrand) attrBrand = val
      else if (key === "form" && !form) form = val
      else if (key === "therapeutic class" && !therapeuticClass) therapeuticClass = val
      else if (key === "generic category" && !genericCategory) genericCategory = val
      else if (key === "composition" && !composition) composition = val
      else if (
        key === "requires_prescription" ||
        key === "rx class" ||
        key === "medical item type"
      ) {
        if (/^(true|yes|1-scheduled|4-scheduled)/i.test(val)) {
          requiresPrescription = true
        }
      }
    }

    const activeBrand =
      product.brand && product.brand.is_active !== false ? product.brand : null
    const brandName = asNonEmpty(activeBrand?.name) ?? attrBrand
    const brandId = asNonEmpty(activeBrand?.id)
    const brandHandle = asNonEmpty(activeBrand?.handle)

    const { priceMin, priceMax, mrpMin, discountPct } = pricing

    const branchIds = branchIdsBySeller.get(sellerId) ?? []
    const { docs: prodStockDocs, hasAnyStock } = computeProductBranchStock(
      product,
      sellerId,
      branchIds,
      levelFreeByItemAndLoc,
      nowSec,
      switchedOff
    )
    stockDocs.push(...prodStockDocs)

    const skus = [
      ...new Set(
        (product.variants ?? [])
          .map((v) => asNonEmpty(v.sku))
          .filter((s): s is string => Boolean(s))
      ),
    ]
    const barcodes = [
      ...new Set(
        (product.variants ?? [])
          .map((v) => asNonEmpty(v.barcode))
          .filter((s): s is string => Boolean(s))
      ),
    ]
    const variantTitles = [
      ...new Set(
        (product.variants ?? [])
          .map((v) => asNonEmpty(v.title))
          .filter((s): s is string => typeof s === "string" && s.toLowerCase() !== "default")
      ),
    ]

    const categoryIds = (product.categories ?? [])
      .map((c) => asNonEmpty(c.id))
      .filter((s): s is string => Boolean(s))
    const categoryNames = (product.categories ?? [])
      .map((c) => asNonEmpty(c.name))
      .filter((s): s is string => Boolean(s))
    const tags = (product.tags ?? [])
      .map((t) => asNonEmpty(t.value))
      .filter((s): s is string => Boolean(s))

    const aliases = extractAliases(product.metadata)
    const synonymTerms = computeSynonymTerms(
      [
        asNonEmpty(product.title) ?? "",
        brandName ?? "",
        composition ?? "",
        form ?? "",
        ...aliases,
        ...categoryNames,
        ...tags,
        ...variantTitles,
      ],
      synonymGroupsBySeller.get(sellerId) ?? []
    )
    const createdAtMs = product.created_at ? new Date(product.created_at).getTime() : Date.now()
    const createdAtSec = Number.isFinite(createdAtMs)
      ? Math.floor(createdAtMs / 1000)
      : nowSec

    const doc: SearchProductDocument = {
      id: product.id,
      seller_id: sellerId,
      seller_handle: sellerHandle,
      seller_status: sellerStatus,
      handle: asNonEmpty(product.handle) ?? product.id,
      ...(asNonEmpty(product.thumbnail) ? { thumbnail: asNonEmpty(product.thumbnail) } : {}),
      title: asNonEmpty(product.title) ?? product.id,
      ...(asNonEmpty(product.subtitle) ? { subtitle: asNonEmpty(product.subtitle) } : {}),
      ...(asNonEmpty(product.description) ? { description: asNonEmpty(product.description) } : {}),
      ...(aliases.length ? { aliases } : {}),
      ...(synonymTerms.length ? { synonym_terms: synonymTerms } : {}),
      ...(brandId ? { brand_id: brandId } : {}),
      ...(brandName ? { brand: brandName } : {}),
      ...(brandHandle ? { brand_handle: brandHandle } : {}),
      ...(form ? { form } : {}),
      ...(therapeuticClass ? { therapeutic_class: therapeuticClass } : {}),
      ...(genericCategory ? { generic_category: genericCategory } : {}),
      ...(composition ? { composition } : {}),
      ...(attributesKv.size ? { attributes_kv: [...attributesKv] } : {}),
      ...(categoryIds.length ? { category_ids: categoryIds } : {}),
      ...(categoryNames.length ? { category_names: categoryNames } : {}),
      ...(asNonEmpty(product.collection?.id)
        ? { collection_id: asNonEmpty(product.collection?.id) }
        : {}),
      ...(asNonEmpty(product.collection?.title)
        ? { collection_title: asNonEmpty(product.collection?.title) }
        : {}),
      ...(tags.length ? { tags } : {}),
      ...(skus.length ? { skus } : {}),
      ...(barcodes.length ? { barcodes } : {}),
      ...(variantTitles.length ? { variant_titles: variantTitles } : {}),
      requires_prescription: requiresPrescription,
      price_min: priceMin,
      price_max: priceMax,
      ...(mrpMin !== undefined ? { mrp_min: mrpMin } : {}),
      discount_pct: discountPct,
      has_any_stock: hasAnyStock,
      rating: 0,
      review_count: 0,
      popularity_score: hasAnyStock ? 10 : 1,
      created_at: createdAtSec,
      indexed_at: nowSec,
    }
    productDocs.push(doc)
  }

  const indexed = new Set(productDocs.map((d) => d.id))
  return {
    productDocs,
    stockDocs,
    skippedIds: uniqueIds.filter((id) => !indexed.has(id)),
  }
}

/**
 * Lightweight stock-only transformer used during high-frequency GoFrugal
 * inventory syncs so `products` documents are not unnecessarily re-indexed.
 */
export async function loadBranchStockDocumentsForProducts(
  container: MedusaContainer,
  productIds: string[]
): Promise<{
  stockDocs: SearchBranchStockDocument[]
  /** Product-level `has_any_stock` to patch onto existing product documents. */
  productStock: { id: string; has_any_stock: boolean; popularity_score: number }[]
}> {
  const uniqueIds = [...new Set(productIds.filter(Boolean))]
  if (!uniqueIds.length) {
    return { stockDocs: [], productStock: [] }
  }

  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)

  const { data } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "status",
      "seller.id",
      "variants.id",
      "variants.manage_inventory",
      "variants.allow_backorder",
      "variants.variant_availability.is_available",
      "variants.variant_availability.unavailable_until",
      "variants.inventory_items.inventory_item_id",
      "variants.inventory_items.required_quantity",
    ],
    filters: { id: uniqueIds, status: ProductStatus.PUBLISHED },
  })

  const products = data as unknown as RawProductRow[]
  if (!products.length) {
    return { stockDocs: [], productStock: [] }
  }

  const sellerIds = [
    ...new Set(
      products
        .map((p) => p.seller?.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ]
  const branchIdsBySeller = new Map<string, string[]>()
  await Promise.all(
    sellerIds.map(async (sellerId) => {
      branchIdsBySeller.set(sellerId, await listSellerBranchIds(container, sellerId))
    })
  )

  const allInventoryItemIds = [
    ...new Set(
      products.flatMap((p) =>
        (p.variants ?? []).flatMap((v) =>
          (v.inventory_items ?? [])
            .map((ii) => ii.inventory_item_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0)
        )
      )
    ),
  ]
  const allBranchIds = [...new Set([...branchIdsBySeller.values()].flat())]

  const switchedOff = await listBranchUnavailable(
    container,
    products.flatMap((p) => (p.variants ?? []).map((v) => v.id).filter((id): id is string => !!id)),
    allBranchIds
  )
  const levelFreeByItemAndLoc = new Map<string, number>()
  if (allInventoryItemIds.length && allBranchIds.length) {
    const levels = await inventory.listInventoryLevels(
      { inventory_item_id: allInventoryItemIds, location_id: allBranchIds },
      { take: null }
    )
    for (const level of levels) {
      const free = Number(level.stocked_quantity ?? 0) - Number(level.reserved_quantity ?? 0)
      levelFreeByItemAndLoc.set(
        `${level.inventory_item_id}__${level.location_id}`,
        Math.max(0, free)
      )
    }
  }

  const nowSec = Math.floor(Date.now() / 1000)
  const stockDocs: SearchBranchStockDocument[] = []
  const productStock: { id: string; has_any_stock: boolean; popularity_score: number }[] = []
  for (const product of products) {
    const sellerId = asNonEmpty(product.seller?.id)
    if (!sellerId) continue
    const branchIds = branchIdsBySeller.get(sellerId) ?? []
    const { docs, hasAnyStock } = computeProductBranchStock(
      product,
      sellerId,
      branchIds,
      levelFreeByItemAndLoc,
      nowSec,
      switchedOff
    )
    stockDocs.push(...docs)
    productStock.push({
      id: product.id,
      has_any_stock: hasAnyStock,
      popularity_score: hasAnyStock ? 10 : 1,
    })
  }
  return { stockDocs, productStock }
}

/**
 * Build brand + category suggestion entities for a seller so typeahead
 * (`/suggest`) returns instant matching brands and categories alongside products.
 */
export async function buildSuggestionEntitiesForSeller(
  container: MedusaContainer,
  sellerId: string
): Promise<SearchSuggestionEntityDocument[]> {
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const brandService = container.resolve<BrandModuleService>(MercurModules.BRAND)

  const { data: productLinks } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: sellerId },
  })
  const sellerProductIds = (productLinks as unknown as { product_id: string }[]).map(
    (l) => l.product_id
  )
  if (!sellerProductIds.length) {
    return []
  }

  const { data: publishedProducts } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "brand.id",
      "categories.id",
      "categories.name",
      "categories.handle",
      "attribute_values.value",
      "attribute_values.attribute.name",
    ],
    filters: { id: sellerProductIds, status: ProductStatus.PUBLISHED },
  })

  const brandCounts = new Map<string, number>()
  const attrBrandCounts = new Map<string, number>()
  const catInfo = new Map<string, { name: string; handle: string; count: number }>()

  for (const prod of publishedProducts as unknown as RawProductRow[]) {
    const bid = asNonEmpty(prod.brand?.id)
    if (bid) {
      brandCounts.set(bid, (brandCounts.get(bid) ?? 0) + 1)
    } else {
      const attrBrand = (prod.attribute_values ?? []).find(
        (av) => av.attribute?.name?.trim().toLowerCase() === "brand"
      )?.value?.trim()
      if (attrBrand) {
        attrBrandCounts.set(attrBrand, (attrBrandCounts.get(attrBrand) ?? 0) + 1)
      }
    }

    for (const cat of prod.categories ?? []) {
      const cid = asNonEmpty(cat.id)
      const cname = asNonEmpty(cat.name)
      if (!cid || !cname) continue
      const existing = catInfo.get(cid)
      if (existing) {
        existing.count++
      } else {
        catInfo.set(cid, {
          name: cname,
          handle: toPublicCategoryHandle(sellerId, asNonEmpty(cat.handle)) ?? cid,
          count: 1,
        })
      }
    }
  }

  const docs: SearchSuggestionEntityDocument[] = []

  // First-class brands from BrandModule
  const activeBrands = await brandService.listBrands(
    { seller_id: sellerId, is_active: true },
    { take: null }
  )
  const seenBrandNames = new Set<string>()
  for (const b of activeBrands) {
    const count = brandCounts.get(b.id) ?? 0
    if (count <= 0) continue
    seenBrandNames.add(b.name.toLowerCase())
    docs.push({
      id: `${sellerId}__brand__${b.id}`,
      seller_id: sellerId,
      entity_type: "brand",
      entity_id: b.id,
      name: b.name,
      handle: b.handle,
      product_count: count,
    })
  }

  // Fallback attribute-derived brands (e.g., GoFrugal manufacturer attribute before Brand entity link)
  for (const [name, count] of attrBrandCounts.entries()) {
    if (seenBrandNames.has(name.toLowerCase())) continue
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
    docs.push({
      id: `${sellerId}__brand__attr_${slug || name}`,
      seller_id: sellerId,
      entity_type: "brand",
      entity_id: `attr_${slug || name}`,
      name,
      handle: slug || name,
      product_count: count,
    })
  }

  // Categories
  for (const [cid, info] of catInfo.entries()) {
    docs.push({
      id: `${sellerId}__category__${cid}`,
      seller_id: sellerId,
      entity_type: "category",
      entity_id: cid,
      name: info.name,
      handle: info.handle,
      product_count: info.count,
    })
  }

  return docs
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}
