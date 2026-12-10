import { MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, ProductStatus } from "@medusajs/framework/utils"
import type {
  SearchProductHit,
  SearchProductsInput,
  SearchProductsResult,
  SearchSuggestResult,
} from "@mercurjs/types"

import { loadAndTransformSearchProducts } from "../../../../../../workflows/search"

/**
 * Graceful Postgres fallback when Typesense is unconfigured or temporarily
 * unreachable (NFR-03). Preserves the exact storefront response shape.
 */
export async function fallbackSearchProducts(
  container: MedusaContainer,
  input: SearchProductsInput
): Promise<SearchProductsResult> {
  const startedAt = Date.now()
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const page = Math.max(1, Math.floor(input.page ?? 1))
  const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 20)))
  const skip = (page - 1) * limit

  const { data: links } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: input.seller_id },
  })
  const sellerProductIds = (links as unknown as { product_id: string }[]).map(
    (l) => l.product_id
  )

  if (!sellerProductIds.length) {
    return {
      products: [],
      count: 0,
      page,
      limit,
      total_pages: 0,
      processing_time_ms: Date.now() - startedAt,
      query: input.query ?? "",
      facets: [],
      engine: "postgres_fallback",
    }
  }

  const filters: Record<string, unknown> = {
    id: sellerProductIds,
    status: ProductStatus.PUBLISHED,
  }
  const q = (input.query ?? "").trim()
  if (q && q !== "*") {
    filters.q = q
  }
  if (input.filters?.category_ids?.length) {
    filters.categories = { id: input.filters.category_ids }
  }

  const { data: matched, metadata } = await query.graph({
    entity: "product",
    fields: ["id"],
    filters,
    pagination: { skip, take: limit },
  })

  const matchedIds = (matched as unknown as { id: string }[]).map((p) => p.id)
  const { productDocs, stockDocs } = await loadAndTransformSearchProducts(
    container,
    matchedIds
  )

  const stockByProduct = new Map(
    stockDocs
      .filter((s) => !input.location_id || s.location_id === input.location_id)
      .map((s) => [s.product_id, s.stock_state])
  )

  let hits: SearchProductHit[] = productDocs.map((doc) => ({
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
    stock_state: input.location_id ? (stockByProduct.get(doc.id) ?? "out_of_stock") : null,
    rating: doc.rating,
    review_count: doc.review_count,
  }))

  if (typeof input.filters?.price_min === "number") {
    hits = hits.filter((h) => h.price_min >= input.filters!.price_min!)
  }
  if (typeof input.filters?.price_max === "number") {
    hits = hits.filter((h) => h.price_min <= input.filters!.price_max!)
  }
  if (input.filters?.in_stock_only) {
    hits = hits.filter((h) =>
      input.location_id ? h.stock_state !== "out_of_stock" : h.has_any_stock
    )
  }

  const count = metadata?.count ?? hits.length
  return {
    products: hits,
    count,
    page,
    limit,
    total_pages: count > 0 ? Math.ceil(count / limit) : 0,
    processing_time_ms: Date.now() - startedAt,
    query: q,
    facets: [],
    engine: "postgres_fallback",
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
  return {
    query: q,
    processing_time_ms: res.processing_time_ms,
    products: res.products,
    brands: [],
    categories: [],
    popular_queries: [],
    engine: "postgres_fallback",
  }
}
