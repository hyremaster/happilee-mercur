import { MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  MercurModules,
  SEARCH_PRICE_BUCKETS,
  SEARCH_RATING_BUCKETS,
  SearchFacetGroup,
  SearchProductDocument,
  SearchProductFilters,
  SearchProductHit,
  SearchProductsInput,
  SearchProductsResult,
  SearchStockState,
  SearchSuggestResult,
} from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../../modules/search"
import { listStoreProductIds } from "../../../../../../workflows/marketplace-profile/utils/store-product-pool"
import {
  chunkArray,
  loadAndTransformSearchProducts,
} from "../../../../../../workflows/search"

/**
 * Most candidates the fallback ranks per request. It loads and transforms each
 * one, so it stays small: results past this are not reachable while degraded.
 */
const MAX_CANDIDATES = 300

type Candidate = { doc: SearchProductDocument; stock: SearchStockState | null }

type ListField = {
  filterKey: keyof SearchProductFilters
  facet: string
  values: (doc: SearchProductDocument) => string[]
}

/** Same filters and facet fields as the Typesense query, so both engines agree. */
const LIST_FIELDS: ListField[] = [
  { filterKey: "brands", facet: "brand", values: (d) => (d.brand ? [d.brand] : []) },
  { filterKey: "brand_ids", facet: "brand_id", values: (d) => (d.brand_id ? [d.brand_id] : []) },
  { filterKey: "forms", facet: "form", values: (d) => (d.form ? [d.form] : []) },
  { filterKey: "category_ids", facet: "category_ids", values: (d) => d.category_ids ?? [] },
  {
    filterKey: "therapeutic_classes",
    facet: "therapeutic_class",
    values: (d) => (d.therapeutic_class ? [d.therapeutic_class] : []),
  },
  {
    filterKey: "generic_categories",
    facet: "generic_category",
    values: (d) => (d.generic_category ? [d.generic_category] : []),
  },
  { filterKey: "attributes", facet: "attributes_kv", values: (d) => d.attributes_kv ?? [] },
  { filterKey: "tags", facet: "tags", values: (d) => d.tags ?? [] },
]

function matches(c: Candidate, input: SearchProductsInput, omit?: keyof SearchProductFilters) {
  const f = input.filters
  const d = c.doc
  for (const field of LIST_FIELDS) {
    if (field.filterKey === omit || field.filterKey === "category_ids") continue
    const wanted = f?.[field.filterKey]
    if (Array.isArray(wanted) && wanted.length) {
      const have = field.values(d)
      if (!(wanted as string[]).some((w) => have.includes(w))) return false
    }
  }
  if (omit !== "price_ranges" && f?.price_ranges?.length) {
    const inRange = SEARCH_PRICE_BUCKETS.some(
      (b) => f.price_ranges?.includes(b.label) && d.price_min >= b.min && d.price_min < b.max
    )
    if (!inRange) return false
  }
  if (typeof f?.price_min === "number" && d.price_min < f.price_min) return false
  if (typeof f?.price_max === "number" && d.price_min > f.price_max) return false
  if (typeof f?.discount_min === "number" && d.discount_pct < Math.floor(f.discount_min)) {
    return false
  }
  if (typeof f?.rating_min === "number" && d.rating < f.rating_min) return false
  if (typeof f?.requires_prescription === "boolean") {
    if (d.requires_prescription !== f.requires_prescription) return false
  }
  if (f?.in_stock_only) {
    if (input.location_id ? !c.stock || c.stock === "out_of_stock" : !d.has_any_stock) {
      return false
    }
  }
  return true
}

const stockRank = (s: SearchStockState | null) =>
  s === "in_stock" ? 2 : s === "low_stock" ? 1 : 0

function sortCandidates(list: Candidate[], input: SearchProductsInput): Candidate[] {
  const availability = (c: Candidate) =>
    input.location_id ? stockRank(c.stock) : c.doc.has_any_stock ? 1 : 0
  const by: Record<string, (a: Candidate, b: Candidate) => number> = {
    price_asc: (a, b) => a.doc.price_min - b.doc.price_min,
    price_desc: (a, b) => b.doc.price_min - a.doc.price_min,
    discount_desc: (a, b) => b.doc.discount_pct - a.doc.discount_pct,
    newest: (a, b) => b.doc.created_at - a.doc.created_at,
    rating: (a, b) => b.doc.rating - a.doc.rating || b.doc.review_count - a.doc.review_count,
    popularity: (a, b) => b.doc.popularity_score - a.doc.popularity_score,
    relevance: (a, b) =>
      b.doc.popularity_score - a.doc.popularity_score ||
      b.doc.created_at - a.doc.created_at,
  }
  const compare = by[input.sort ?? "relevance"] ?? by.relevance
  // What the shopper can buy comes first in every sort, as in the Typesense query.
  return [...list].sort((a, b) => availability(b) - availability(a) || compare(a, b))
}

function buildFacets(candidates: Candidate[], input: SearchProductsInput): SearchFacetGroup[] {
  const groups: SearchFacetGroup[] = []
  for (const field of LIST_FIELDS) {
    if (field.filterKey === "brand_ids") continue
    // Disjunctive: a field's own selection doesn't narrow its own counts.
    const pool = candidates.filter((c) => matches(c, input, field.filterKey))
    const counts = new Map<string, number>()
    for (const c of pool) {
      for (const v of new Set(field.values(c.doc))) counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    if (counts.size) {
      groups.push({
        field: field.facet,
        counts: [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 50)
          .map(([value, count]) => ({ value, count })),
      })
    }
  }

  const matched = candidates.filter((c) => matches(c, input))
  const range = (
    field: string,
    pool: Candidate[],
    buckets: { label: string; min: number; max: number }[],
    pick: (d: SearchProductDocument) => number
  ) => {
    const counts = buckets
      .map((b) => ({
        value: b.label,
        count: pool.filter((c) => pick(c.doc) >= b.min && pick(c.doc) < b.max).length,
      }))
      .filter((b) => b.count > 0)
    if (counts.length) groups.push({ field, counts })
  }
  // Price ranges are multi-select: the chosen ranges don't narrow their own counts.
  const priceRangePool = candidates.filter((c) => matches(c, input, "price_ranges"))
  range("price_min", priceRangePool, SEARCH_PRICE_BUCKETS, (d) => d.price_min)
  range("rating", matched, SEARCH_RATING_BUCKETS, (d) => d.rating)

  const discounts = new Map<string, number>()
  for (const c of matched) {
    const k = String(c.doc.discount_pct)
    discounts.set(k, (discounts.get(k) ?? 0) + 1)
  }
  if (discounts.size) {
    groups.push({
      field: "discount_pct",
      counts: [...discounts.entries()].map(([value, count]) => ({ value, count })),
    })
  }
  return groups
}

function toHit(c: Candidate, input: SearchProductsInput): SearchProductHit {
  const doc = c.doc
  return {
    id: doc.id,
    title: doc.title,
    subtitle: doc.subtitle ?? null,
    handle: doc.handle,
    thumbnail: doc.thumbnail ?? null,
    brand: doc.brand ?? null,
    brand_id: doc.brand_id ?? null,
    brand_handle: doc.brand_handle ?? null,
    form: doc.form ?? null,
    therapeutic_class: doc.therapeutic_class ?? null,
    generic_category: doc.generic_category ?? null,
    composition: doc.composition ?? null,
    category_ids: doc.category_ids ?? [],
    category_names: doc.category_names ?? [],
    tags: doc.tags ?? [],
    price_min: doc.price_min,
    price_max: doc.price_max,
    mrp_min: doc.mrp_min ?? null,
    discount_pct: doc.discount_pct,
    requires_prescription: doc.requires_prescription,
    has_any_stock: doc.has_any_stock,
    stock_state: input.location_id ? (c.stock ?? "out_of_stock") : null,
    rating: doc.rating,
    review_count: doc.review_count,
  }
}

/**
 * Postgres fallback when Typesense is unconfigured or unreachable (NFR-03).
 * Same response shape, filters, sorts and facet fields as the Typesense path,
 * over at most MAX_CANDIDATES text matches (no typo tolerance or relevance
 * ranking), so the response is marked `degraded`.
 */
export async function fallbackSearchProducts(
  container: MedusaContainer,
  input: SearchProductsInput
): Promise<SearchProductsResult> {
  const startedAt = Date.now()
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const page = Math.max(1, Math.floor(input.page ?? 1))
  const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 20)))
  const q = (input.query ?? "").trim()

  const empty: SearchProductsResult = {
    products: [],
    count: 0,
    page,
    limit,
    total_pages: 0,
    processing_time_ms: 0,
    query: q,
    facets: [],
    engine: "postgres_fallback",
    degraded: true,
  }

  // Newest first; text search runs in the product module, so it narrows the pool afterwards.
  const pool = await listStoreProductIds(
    container,
    {
      sellerId: input.seller_id,
      ...(input.filters?.category_ids?.length ? { categoryIds: input.filters.category_ids } : {}),
    },
    { newestFirst: true, ...(q && q !== "*" ? {} : { take: MAX_CANDIDATES }) }
  )
  if (!pool.length) {
    return { ...empty, processing_time_ms: Date.now() - startedAt }
  }

  let matchedIds = pool
  if (q && q !== "*") {
    const { data: matched } = await query.graph({
      entity: "product",
      fields: ["id"],
      filters: { id: pool, q },
    })
    const hits = new Set((matched as unknown as { id: string }[]).map((p) => p.id))
    matchedIds = pool.filter((id) => hits.has(id)).slice(0, MAX_CANDIDATES)
  }

  const candidates: Candidate[] = []
  for (const batch of chunkArray(matchedIds, 100)) {
    const { productDocs, stockDocs } = await loadAndTransformSearchProducts(container, batch)
    const stockByProduct = new Map(
      stockDocs
        .filter((s) => input.location_id && s.location_id === input.location_id)
        .map((s) => [s.product_id, s.stock_state])
    )
    for (const doc of productDocs) {
      candidates.push({ doc, stock: stockByProduct.get(doc.id) ?? null })
    }
  }

  const filtered = sortCandidates(
    candidates.filter((c) => matches(c, input)),
    input
  )
  const count = filtered.length
  return {
    products: filtered.slice((page - 1) * limit, page * limit).map((c) => toHit(c, input)),
    count,
    page,
    limit,
    total_pages: count > 0 ? Math.ceil(count / limit) : 0,
    processing_time_ms: Date.now() - startedAt,
    query: q,
    facets: buildFacets(candidates, input),
    engine: "postgres_fallback",
    degraded: true,
  }
}

export async function fallbackSuggest(
  container: MedusaContainer,
  sellerId: string,
  q: string,
  locationId?: string | null
): Promise<SearchSuggestResult> {
  const res = await fallbackSearchProducts(container, {
    seller_id: sellerId,
    query: q,
    page: 1,
    limit: 5,
    location_id: locationId,
  })
  // Trending terms live in Postgres, so they still work while Typesense is down.
  const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
  const popular = await (q
    ? search.listTrendingForPrefix(sellerId, q, 3)
    : search.listTrending(sellerId)
  ).catch(() => [])
  return {
    query: q,
    processing_time_ms: res.processing_time_ms,
    products: res.products,
    brands: [],
    categories: [],
    popular_queries: popular,
    engine: "postgres_fallback",
  }
}
