import { MedusaService } from "@medusajs/framework/utils"
import type {
  SearchAnalyticsResult,
  SearchBranchStockDocument,
  SearchFacetGroup,
  SearchHealthResult,
  SearchProductDocument,
  SearchProductHit,
  SearchProductsInput,
  SearchProductsResult,
  SearchSortOption,
  SearchStockState,
  SearchSuggestResult,
  SearchSuggestionEntityDocument,
} from "@mercurjs/types"

import { SearchOverride, SearchSynonym } from "./models"
import {
  buildAnalyticsQuerySchema,
  buildBranchStockSchema,
  buildCollectionNames,
  buildProductsSchema,
  buildSuggestionEntitiesSchema,
  DEFAULT_PHARMACY_SYNONYMS,
  SearchCollectionNames,
  sellerCurationSetName,
  sellerSynonymSetName,
} from "./utils/schemas"
import {
  escapeTypesenseFilterValue,
  formatTypesenseFilterList,
  TypesenseClient,
  TypesenseCurationItem,
  TypesenseHighlight,
  TypesenseHttpError,
  TypesenseMultiSearchItem,
  TypesenseSearchHit,
  TypesenseSearchParams,
  TypesenseSynonymSetItem,
} from "./utils/typesense-client"

export interface SearchModuleOptions {
  host?: string
  apiKey?: string
  collectionPrefix?: string
  searchTimeoutMs?: number
  writeTimeoutMs?: number
}

const QUERY_BY =
  "title,brand,aliases,composition,category_names,tags,form,therapeutic_class,skus,barcodes,variant_titles,description"
const QUERY_BY_WEIGHTS = "10,8,7,6,5,4,3,3,9,9,4,1"
const NUM_TYPOS = "2,2,1,2,1,1,1,1,0,0,1,1"
const INFIX =
  "fallback,fallback,fallback,fallback,off,off,off,off,always,off,off,off"

const DEFAULT_FACET_BY =
  "brand,form,category_ids,therapeutic_class,generic_category,attributes_kv,discount_pct,price_min(Under 200:[0,200],200-500:[200,500],500-1000:[500,1000],1000+:[1000,999999])"

function toStringArray(value: unknown): string[] {
  const arr = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { values?: unknown }).values)
      ? (value as { values: unknown[] }).values
      : []
  return arr.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
}

function toHighlightsMap(highlights?: TypesenseHighlight[]): Record<string, string> | undefined {
  if (!highlights?.length) {
    return undefined
  }
  const map: Record<string, string> = {}
  for (const h of highlights) {
    const snippet = h.snippet ?? h.value ?? h.snippets?.[0] ?? h.values?.[0]
    if (snippet) {
      map[h.field] = snippet
    }
  }
  return Object.keys(map).length ? map : undefined
}

function extractJoinedStockState(
  doc: SearchProductDocument & Record<string, unknown>,
  branchStockCollection: string
): SearchStockState | null {
  const joined = doc[branchStockCollection] as
    | { stock_state?: unknown }
    | { stock_state?: unknown }[]
    | undefined
  const first = Array.isArray(joined) ? joined[0] : joined
  const state = first?.stock_state
  if (state === "in_stock" || state === "low_stock" || state === "out_of_stock") {
    return state
  }
  return null
}

function toProductHit(
  hit: TypesenseSearchHit<SearchProductDocument>,
  branchStockCollection: string
): SearchProductHit {
  const doc = hit.document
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
    price_min: doc.price_min ?? 0,
    price_max: doc.price_max ?? doc.price_min ?? 0,
    mrp_min: doc.mrp_min ?? null,
    discount_pct: doc.discount_pct ?? 0,
    requires_prescription: Boolean(doc.requires_prescription),
    has_any_stock: Boolean(doc.has_any_stock),
    stock_state: extractJoinedStockState(doc, branchStockCollection),
    rating: doc.rating ?? 0,
    review_count: doc.review_count ?? 0,
    highlights: toHighlightsMap(hit.highlights),
  }
}

export default class SearchModuleService extends MedusaService({
  SearchSynonym,
  SearchOverride,
}) {
  private readonly options_: SearchModuleOptions
  private client_: TypesenseClient | null = null
  private clientKey_ = ""
  private ensured_ = false

  constructor(container: Record<string, unknown>, options?: SearchModuleOptions) {
    super(container)
    this.options_ = options ?? {}
  }

  private resolveConfig(): {
    host: string | null
    apiKey: string | null
    collectionPrefix: string
    searchTimeoutMs: number
    writeTimeoutMs: number
  } {
    const host = (this.options_.host ?? process.env.TYPESENSE_HOST ?? "").trim() || null
    const apiKey = (this.options_.apiKey ?? process.env.TYPESENSE_API_KEY ?? "").trim() || null
    const collectionPrefix = (
      this.options_.collectionPrefix ??
      process.env.TYPESENSE_COLLECTION_PREFIX ??
      ""
    ).trim()
    const searchTimeoutMs =
      this.options_.searchTimeoutMs ??
      (Number(process.env.TYPESENSE_TIMEOUT_MS) || 1500)
    const writeTimeoutMs = this.options_.writeTimeoutMs ?? 15000
    return { host, apiKey, collectionPrefix, searchTimeoutMs, writeTimeoutMs }
  }

  getCollectionNames(): SearchCollectionNames {
    return buildCollectionNames(this.resolveConfig().collectionPrefix)
  }

  isEnabled(): boolean {
    const cfg = this.resolveConfig()
    return Boolean(cfg.host && cfg.apiKey)
  }

  getClient(): TypesenseClient | null {
    const cfg = this.resolveConfig()
    if (!cfg.host || !cfg.apiKey) {
      return null
    }
    const key = `${cfg.host}|${cfg.apiKey}|${cfg.searchTimeoutMs}|${cfg.writeTimeoutMs}`
    if (!this.client_ || this.clientKey_ !== key) {
      this.client_ = new TypesenseClient({
        host: cfg.host,
        apiKey: cfg.apiKey,
        searchTimeoutMs: cfg.searchTimeoutMs,
        writeTimeoutMs: cfg.writeTimeoutMs,
      })
      this.clientKey_ = key
      this.ensured_ = false
    }
    return this.client_
  }

  private requireClient(): TypesenseClient {
    const client = this.getClient()
    if (!client) {
      throw new Error(
        "Typesense search is not configured. Set TYPESENSE_HOST and TYPESENSE_API_KEY."
      )
    }
    return client
  }

  async ensureCollections(force = false): Promise<string> {
    const client = this.requireClient()
    const names = this.getCollectionNames()

    if (this.ensured_ && !force) {
      const alias = await client.getAlias(names.productsAlias)
      if (alias?.collection_name) {
        return alias.collection_name
      }
    }

    // 1. Products alias + initial backing collection.
    let alias = await client.getAlias(names.productsAlias)
    let activeProductsCollection = alias?.collection_name ?? null

    if (!activeProductsCollection) {
      const existingInitial = await client.getCollection(names.productsInitial)
      if (!existingInitial) {
        await client.createCollection(buildProductsSchema(names.productsInitial))
      }
      alias = await client.upsertAlias(names.productsAlias, names.productsInitial)
      activeProductsCollection = alias.collection_name
    } else {
      const targetExists = await client.getCollection(activeProductsCollection)
      if (!targetExists) {
        await client.createCollection(buildProductsSchema(activeProductsCollection))
      }
    }

    // 2. Branch stock JOIN collection referencing the active products collection.
    const stockCol = await client.getCollection(names.branchStock)
    if (!stockCol) {
      await client.createCollection(
        buildBranchStockSchema(names.branchStock, activeProductsCollection)
      )
    }

    // 3. Brand + Category autosuggest entities.
    const entitiesCol = await client.getCollection(names.suggestionEntities)
    if (!entitiesCol) {
      await client.createCollection(
        buildSuggestionEntitiesSchema(names.suggestionEntities)
      )
    }

    // 4. Native Typesense Analytics collections + rules (best-effort).
    for (const analyticsCol of [names.popularQueries, names.nohitsQueries]) {
      const exists = await client.getCollection(analyticsCol)
      if (!exists) {
        await client.createCollection(buildAnalyticsQuerySchema(analyticsCol))
      }
    }

    await client.upsertAnalyticsRule({
      name: names.popularRuleName,
      type: "popular_queries",
      collection: names.productsAlias,
      event_type: "search",
      params: {
        source: { collections: [names.productsAlias] },
        destination: { collection: names.popularQueries },
        limit: 1000,
        expand_query: false,
      },
    })

    await client.upsertAnalyticsRule({
      name: names.nohitsRuleName,
      type: "nohits_queries",
      collection: names.productsAlias,
      event_type: "search",
      params: {
        source: { collections: [names.productsAlias] },
        destination: { collection: names.nohitsQueries },
        limit: 1000,
      },
    })

    this.ensured_ = true
    return activeProductsCollection
  }

  /**
   * Create a fresh versioned `products_v{ts}` collection for zero-downtime
   * re-indexing; call `swapProductsAlias()` after importing documents.
   */
  async createNextProductsCollection(): Promise<string> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const nextName = `${names.productsAlias}_v${Date.now()}`
    await client.createCollection(buildProductsSchema(nextName))
    return nextName
  }

  /**
   * Atomically point `products` alias at `nextCollection`, recreate
   * `product_branch_stock` pointing at `nextCollection`, and remove the old
   * backing products collection.
   */
  async swapProductsAlias(nextCollection: string): Promise<string | null> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const previous = (await client.getAlias(names.productsAlias))?.collection_name ?? null

    await client.upsertAlias(names.productsAlias, nextCollection)

    // Recreate branch stock collection so its JOIN reference points at the new target.
    await client.deleteCollection(names.branchStock)
    await client.createCollection(
      buildBranchStockSchema(names.branchStock, nextCollection)
    )

    if (previous && previous !== nextCollection) {
      await client.deleteCollection(previous)
    }

    this.ensured_ = true
    return previous
  }

  async upsertProducts(
    documents: SearchProductDocument[],
    targetCollection?: string
  ): Promise<{ imported: number; failed: number; errors: string[] }> {
    const client = this.getClient()
    if (!client || !documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const collection = targetCollection ?? (await this.ensureCollections())
    return client.importDocuments(collection, documents, "upsert")
  }

  async deleteProducts(ids: string[]): Promise<void> {
    const client = this.getClient()
    if (!client || !ids.length) {
      return
    }
    const names = this.getCollectionNames()
    await this.ensureCollections()
    await client.deleteByFilter(
      names.productsAlias,
      `id:=${formatTypesenseFilterList(ids)}`
    )
    await client.deleteByFilter(
      names.branchStock,
      `product_id:=${formatTypesenseFilterList(ids)}`
    )
  }

  async upsertBranchStock(
    documents: SearchBranchStockDocument[]
  ): Promise<{ imported: number; failed: number; errors: string[] }> {
    const client = this.getClient()
    if (!client || !documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const names = this.getCollectionNames()
    await this.ensureCollections()
    return client.importDocuments(names.branchStock, documents, "upsert")
  }

  async deleteBranchStockByProducts(productIds: string[]): Promise<void> {
    const client = this.getClient()
    if (!client || !productIds.length) {
      return
    }
    const names = this.getCollectionNames()
    await this.ensureCollections()
    await client.deleteByFilter(
      names.branchStock,
      `product_id:=${formatTypesenseFilterList(productIds)}`
    )
  }

  async replaceSuggestionEntitiesForSeller(
    sellerId: string,
    documents: SearchSuggestionEntityDocument[]
  ): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const names = this.getCollectionNames()
    await this.ensureCollections()
    await client.deleteByFilter(
      names.suggestionEntities,
      `seller_id:=${escapeTypesenseFilterValue(sellerId)}`
    )
    if (documents.length) {
      await client.importDocuments(names.suggestionEntities, documents, "upsert")
    }
  }

  async deleteSellerDocuments(sellerId: string): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const names = this.getCollectionNames()
    await this.ensureCollections()
    const filter = `seller_id:=${escapeTypesenseFilterValue(sellerId)}`
    await client.deleteByFilter(names.branchStock, filter)
    await client.deleteByFilter(names.productsAlias, filter)
    await client.deleteByFilter(names.suggestionEntities, filter)
  }

  async syncSellerSynonymsToEngine(sellerId: string): Promise<number> {
    const client = this.getClient()
    if (!client) {
      return 0
    }
    const cfg = this.resolveConfig()
    const names = this.getCollectionNames()
    const activeCollection = await this.ensureCollections()
    const rows = await this.listSearchSynonyms(
      { seller_id: sellerId, is_active: true },
      { take: null }
    )

    const items: TypesenseSynonymSetItem[] = rows
      .map((row) => ({
        id: row.synonym_key,
        ...(row.root ? { root: row.root } : {}),
        synonyms: toStringArray(row.terms),
      }))
      .filter((item) => item.synonyms.length >= 2 || (item.root && item.synonyms.length >= 1))

    await client.upsertSynonymSet(
      sellerSynonymSetName(sellerId, cfg.collectionPrefix),
      activeCollection || names.productsAlias,
      items
    )
    return items.length
  }

  async deleteSynonymFromEngine(
    sellerId: string,
    synonymKey: string
  ): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const activeCollection = await this.ensureCollections()
    await client.deleteLegacySynonym(activeCollection, synonymKey).catch(() => undefined)
    await this.syncSellerSynonymsToEngine(sellerId).catch(() => undefined)
  }

  async syncSellerOverridesToEngine(sellerId: string): Promise<number> {
    const client = this.getClient()
    if (!client) {
      return 0
    }
    const cfg = this.resolveConfig()
    const names = this.getCollectionNames()
    const activeCollection = await this.ensureCollections()
    const rows = await this.listSearchOverrides(
      { seller_id: sellerId, is_active: true },
      { take: null }
    )

    const items: TypesenseCurationItem[] = rows.map((row) => {
      const pinned = toStringArray(row.pinned_product_ids)
      const hidden = toStringArray(row.hidden_product_ids)
      return {
        id: row.name,
        rule: {
          query: row.query,
          match: row.match_type === "contains" ? "contains" : "exact",
        },
        ...(pinned.length
          ? { includes: pinned.map((id, idx) => ({ id, position: idx + 1 })) }
          : {}),
        ...(hidden.length
          ? { excludes: hidden.map((id) => ({ id })) }
          : {}),
        ...(row.filter_by ? { filter_by: row.filter_by } : {}),
      }
    })

    await client.upsertCurationSet(
      sellerCurationSetName(sellerId, cfg.collectionPrefix),
      activeCollection || names.productsAlias,
      items
    )
    return items.length
  }

  async deleteOverrideFromEngine(
    sellerId: string,
    overrideName: string
  ): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const activeCollection = await this.ensureCollections()
    await client.deleteLegacyOverride(activeCollection, overrideName).catch(() => undefined)
    await this.syncSellerOverridesToEngine(sellerId).catch(() => undefined)
  }

  async seedDefaultPharmacySynonyms(sellerId: string): Promise<number> {
    const existing = await this.listSearchSynonyms(
      { seller_id: sellerId },
      { take: null }
    )
    const existingKeys = new Set(existing.map((r) => r.synonym_key))
    const toCreate = DEFAULT_PHARMACY_SYNONYMS.filter(
      (preset) => !existingKeys.has(preset.id)
    )
    if (toCreate.length) {
      await this.createSearchSynonyms(
        toCreate.map((preset) => ({
          seller_id: sellerId,
          synonym_key: preset.id,
          root: preset.root ?? null,
          terms: { values: preset.synonyms },
          is_active: true,
        }))
      )
    }
    await this.syncSellerSynonymsToEngine(sellerId)
    return toCreate.length
  }

  private buildFilterExpression(
    input: SearchProductsInput,
    branchStockCollection: string
  ): string {
    const clauses: string[] = [
      `seller_id:=${escapeTypesenseFilterValue(input.seller_id)}`,
      `seller_status:=open`,
    ]

    const f = input.filters
    if (f?.category_ids?.length) {
      clauses.push(`category_ids:=${formatTypesenseFilterList(f.category_ids)}`)
    }
    if (f?.brands?.length) {
      clauses.push(`brand:=${formatTypesenseFilterList(f.brands)}`)
    }
    if (f?.brand_ids?.length) {
      clauses.push(`brand_id:=${formatTypesenseFilterList(f.brand_ids)}`)
    }
    if (f?.forms?.length) {
      clauses.push(`form:=${formatTypesenseFilterList(f.forms)}`)
    }
    if (f?.therapeutic_classes?.length) {
      clauses.push(
        `therapeutic_class:=${formatTypesenseFilterList(f.therapeutic_classes)}`
      )
    }
    if (f?.generic_categories?.length) {
      clauses.push(
        `generic_category:=${formatTypesenseFilterList(f.generic_categories)}`
      )
    }
    if (f?.tags?.length) {
      clauses.push(`tags:=${formatTypesenseFilterList(f.tags)}`)
    }
    if (f?.attributes?.length) {
      clauses.push(`attributes_kv:=${formatTypesenseFilterList(f.attributes)}`)
    }
    if (typeof f?.price_min === "number" && Number.isFinite(f.price_min)) {
      clauses.push(`price_min:>=${f.price_min}`)
    }
    if (typeof f?.price_max === "number" && Number.isFinite(f.price_max)) {
      clauses.push(`price_min:<=${f.price_max}`)
    }
    if (typeof f?.discount_min === "number" && Number.isFinite(f.discount_min)) {
      clauses.push(`discount_pct:>=${Math.floor(f.discount_min)}`)
    }
    if (typeof f?.requires_prescription === "boolean") {
      clauses.push(`requires_prescription:=${f.requires_prescription}`)
    }

    if (input.location_id) {
      const locFilter = `location_id:=${escapeTypesenseFilterValue(input.location_id)}`
      if (f?.in_stock_only) {
        clauses.push(`$${branchStockCollection}(${locFilter} && availability_rank:>0)`)
      } else {
        clauses.push(`$${branchStockCollection}(${locFilter})`)
      }
    } else if (f?.in_stock_only) {
      clauses.push(`has_any_stock:=true`)
    }

    return clauses.join(" && ")
  }

  private buildSortExpression(
    sort: SearchSortOption,
    hasQuery: boolean,
    locationId: string | null | undefined,
    branchStockCollection: string
  ): string {
    const availabilityPrefix = locationId
      ? `$${branchStockCollection}(availability_rank:desc)`
      : `has_any_stock:desc`

    switch (sort) {
      case "price_asc":
        return `price_min:asc,popularity_score:desc`
      case "price_desc":
        return `price_min:desc,popularity_score:desc`
      case "discount_desc":
        return `discount_pct:desc,popularity_score:desc`
      case "newest":
        return `created_at:desc`
      case "popularity":
        return `${availabilityPrefix},popularity_score:desc`
      case "rating":
        return `rating:desc,review_count:desc`
      case "relevance":
      default:
        return hasQuery
          ? `${availabilityPrefix},_text_match:desc,popularity_score:desc`
          : `${availabilityPrefix},popularity_score:desc,created_at:desc`
    }
  }

  async searchProducts(input: SearchProductsInput): Promise<SearchProductsResult> {
    const client = this.requireClient()
    const cfg = this.resolveConfig()
    const names = this.getCollectionNames()
    await this.ensureCollections()

    const queryText = (input.query ?? "").trim()
    const hasQuery = queryText.length > 0 && queryText !== "*"
    const page = Math.max(1, Math.floor(input.page ?? 1))
    const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 20)))
    const sort: SearchSortOption = input.sort ?? "relevance"

    const filterBy = this.buildFilterExpression(input, names.branchStock)
    const sortBy = this.buildSortExpression(
      sort,
      hasQuery,
      input.location_id,
      names.branchStock
    )

    const params: TypesenseSearchParams = {
      q: hasQuery ? queryText : "*",
      query_by: QUERY_BY,
      query_by_weights: QUERY_BY_WEIGHTS,
      num_typos: NUM_TYPOS,
      infix: INFIX,
      filter_by: filterBy,
      sort_by: sortBy,
      facet_by: DEFAULT_FACET_BY,
      max_facet_values: 50,
      page,
      per_page: limit,
      drop_tokens_threshold: 1,
      typo_tokens_threshold: 1,
      highlight_fields: "title,brand,composition",
      synonym_sets: sellerSynonymSetName(input.seller_id, cfg.collectionPrefix),
      curation_sets: sellerCurationSetName(input.seller_id, cfg.collectionPrefix),
      analytics_tag: input.seller_id,
      enable_analytics: hasQuery,
    }
    if (input.facet_query?.trim()) {
      params.facet_query = input.facet_query.trim()
    }

    let response = await this.executeSearchWithFallbackSets(
      client,
      names.productsAlias,
      params
    )

    // If JOIN collection has no matching documents yet (e.g., before first stock sync),
    // retry cleanly without the branch JOIN clause so search never breaks.
    if (response.error && input.location_id) {
      const noLocInput: SearchProductsInput = { ...input, location_id: null }
      params.filter_by = this.buildFilterExpression(noLocInput, names.branchStock)
      params.sort_by = this.buildSortExpression(sort, hasQuery, null, names.branchStock)
      response = await this.executeSearchWithFallbackSets(
        client,
        names.productsAlias,
        params
      )
    }

    const products = (response.hits ?? []).map((h) =>
      toProductHit(h, names.branchStock)
    )
    const count = response.found ?? 0
    const facets: SearchFacetGroup[] = (response.facet_counts ?? []).map((f) => ({
      field: f.field_name,
      counts: (f.counts ?? []).map((c) => ({
        value: c.value,
        count: c.count,
        ...(c.highlighted ? { highlighted: c.highlighted } : {}),
      })),
    }))

    // Zero-result recovery (FR-SRCH-005): return popular in-stock items + spell suggestion.
    let fallbackProducts: SearchProductHit[] | undefined
    let didYouMean: string | null | undefined
    if (count === 0 && hasQuery) {
      const [popularRes, suggestQueryRes] = await Promise.allSettled([
        client.search<SearchProductDocument>(names.productsAlias, {
          q: "*",
          query_by: "title",
          filter_by: `seller_id:=${escapeTypesenseFilterValue(input.seller_id)} && seller_status:=open`,
          sort_by: "has_any_stock:desc,popularity_score:desc",
          per_page: 8,
          enable_analytics: false,
        }),
        client.search<{ q: string; count: number }>(names.popularQueries, {
          q: queryText,
          query_by: "q",
          per_page: 1,
          enable_analytics: false,
        }),
      ])

      if (popularRes.status === "fulfilled") {
        fallbackProducts = (popularRes.value.hits ?? []).map((h) =>
          toProductHit(h, names.branchStock)
        )
      }
      if (suggestQueryRes.status === "fulfilled") {
        const suggested = suggestQueryRes.value.hits?.[0]?.document?.q
        if (suggested && suggested.toLowerCase() !== queryText.toLowerCase()) {
          didYouMean = suggested
        }
      }
    }

    return {
      products,
      count,
      page,
      limit,
      total_pages: count > 0 ? Math.ceil(count / limit) : 0,
      processing_time_ms: response.search_time_ms ?? 0,
      query: queryText,
      facets,
      ...(fallbackProducts ? { fallback_products: fallbackProducts } : {}),
      ...(didYouMean !== undefined ? { did_you_mean: didYouMean } : {}),
      engine: "typesense",
    }
  }

  /**
   * Executes search and retries without `synonym_sets`/`curation_sets` if a
   * seller hasn't created those sets yet (Typesense v29 returns 404 when a
   * referenced set doesn't exist).
   */
  private async executeSearchWithFallbackSets(
    client: TypesenseClient,
    collectionName: string,
    params: TypesenseSearchParams
  ) {
    try {
      return await client.search<SearchProductDocument>(collectionName, params)
    } catch (err) {
      if (
        err instanceof TypesenseHttpError &&
        (err.status === 400 || err.status === 404) &&
        (params.synonym_sets || params.curation_sets)
      ) {
        const cleanParams: TypesenseSearchParams = { ...params }
        delete cleanParams.synonym_sets
        delete cleanParams.curation_sets
        return client.search<SearchProductDocument>(collectionName, cleanParams)
      }
      throw err
    }
  }

  async suggest(
    sellerId: string,
    query: string,
    locationId?: string | null
  ): Promise<SearchSuggestResult> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    await this.ensureCollections()

    const q = query.trim()
    const sellerFilter = `seller_id:=${escapeTypesenseFilterValue(sellerId)}`
    const productFilter = locationId
      ? `${sellerFilter} && seller_status:=open && $${names.branchStock}(location_id:=${escapeTypesenseFilterValue(locationId)})`
      : `${sellerFilter} && seller_status:=open`

    const searches: TypesenseMultiSearchItem[] = [
      {
        collection: names.productsAlias,
        q: q || "*",
        query_by: "title,brand,aliases,composition,skus",
        query_by_weights: "10,8,7,6,9",
        num_typos: "2,2,1,2,0",
        infix: "fallback,fallback,fallback,fallback,always",
        filter_by: productFilter,
        sort_by: locationId
          ? `$${names.branchStock}(availability_rank:desc),_text_match:desc,popularity_score:desc`
          : `has_any_stock:desc,_text_match:desc,popularity_score:desc`,
        per_page: 5,
        highlight_fields: "title,brand",
        enable_analytics: false,
      },
      {
        collection: names.suggestionEntities,
        q: q || "*",
        query_by: "name",
        infix: "fallback",
        filter_by: `${sellerFilter} && entity_type:=brand`,
        sort_by: "_text_match:desc,product_count:desc",
        per_page: 3,
        enable_analytics: false,
      },
      {
        collection: names.suggestionEntities,
        q: q || "*",
        query_by: "name",
        infix: "fallback",
        filter_by: `${sellerFilter} && entity_type:=category`,
        sort_by: "_text_match:desc,product_count:desc",
        per_page: 3,
        enable_analytics: false,
      },
      {
        collection: names.popularQueries,
        q: q || "*",
        query_by: "q",
        sort_by: "_text_match:desc,count:desc",
        per_page: 3,
        enable_analytics: false,
      },
    ]

    const multi = await client.multiSearch(searches)
    const [prodRes, brandRes, catRes, popRes] = multi.results

    const products = (prodRes?.hits ?? []).map((h) =>
      toProductHit(
        h as unknown as TypesenseSearchHit<SearchProductDocument>,
        names.branchStock
      )
    )
    const brands = (brandRes?.hits ?? []).map((h) => {
      const d = h.document as unknown as SearchSuggestionEntityDocument
      return {
        id: d.entity_id,
        name: d.name,
        handle: d.handle,
        product_count: d.product_count ?? 0,
      }
    })
    const categories = (catRes?.hits ?? []).map((h) => {
      const d = h.document as unknown as SearchSuggestionEntityDocument
      return {
        id: d.entity_id,
        name: d.name,
        handle: d.handle,
        product_count: d.product_count ?? 0,
      }
    })
    const popularQueries = (popRes?.hits ?? [])
      .map((h) => String(h.document.q ?? "").trim())
      .filter((term) => term.length > 0)

    return {
      query: q,
      processing_time_ms: prodRes?.search_time_ms ?? 0,
      products,
      brands,
      categories,
      popular_queries: popularQueries,
      engine: "typesense",
    }
  }

  async getAnalytics(
    sellerId: string,
    limit = 25
  ): Promise<SearchAnalyticsResult> {
    const client = this.getClient()
    if (!client) {
      return { popular_queries: [], nohits_queries: [] }
    }
    const names = this.getCollectionNames()
    await this.ensureCollections()

    const fetchBucket = async (collection: string) => {
      try {
        const res = await client.search<{ q: string; count: number }>(
          collection,
          {
            q: "*",
            query_by: "q",
            filter_by: `analytics_tag:=${escapeTypesenseFilterValue(sellerId)}`,
            sort_by: "count:desc",
            per_page: limit,
            enable_analytics: false,
          }
        )
        if ((res.found ?? 0) > 0) {
          return (res.hits ?? []).map((h) => ({
            query: String(h.document.q ?? ""),
            count: Number(h.document.count ?? 0),
          }))
        }
        // Fallback when analytics_tag is not supported on older Typesense builds.
        const allRes = await client.search<{ q: string; count: number }>(
          collection,
          {
            q: "*",
            query_by: "q",
            sort_by: "count:desc",
            per_page: limit,
            enable_analytics: false,
          }
        )
        return (allRes.hits ?? []).map((h) => ({
          query: String(h.document.q ?? ""),
          count: Number(h.document.count ?? 0),
        }))
      } catch {
        return []
      }
    }

    const [popular, nohits] = await Promise.all([
      fetchBucket(names.popularQueries),
      fetchBucket(names.nohitsQueries),
    ])
    return {
      popular_queries: popular,
      nohits_queries: nohits,
    }
  }

  async getHealth(): Promise<SearchHealthResult> {
    const cfg = this.resolveConfig()
    const client = this.getClient()
    if (!client) {
      return {
        enabled: false,
        healthy: false,
        engine: "typesense",
        host: null,
        active_products_collection: null,
        collections: [],
      }
    }

    const names = this.getCollectionNames()
    try {
      const [health, cols, alias, metrics] = await Promise.all([
        client.health(),
        client.listCollections().catch(() => []),
        client.getAlias(names.productsAlias).catch(() => null),
        client.metrics().catch((): Record<string, unknown> => ({})),
      ])

      const memBytes = Number(metrics["typesense_memory_active_bytes"] ?? 0)
      return {
        enabled: true,
        healthy: Boolean(health.ok),
        engine: "typesense",
        host: cfg.host,
        active_products_collection: alias?.collection_name ?? null,
        collections: cols.map((c) => ({
          name: c.name,
          num_documents: c.num_documents,
        })),
        ...(Number.isFinite(memBytes) && memBytes > 0
          ? { memory_used_bytes: memBytes }
          : {}),
      }
    } catch (err) {
      return {
        enabled: true,
        healthy: false,
        engine: "typesense",
        host: cfg.host,
        active_products_collection: null,
        collections: [],
        error: err instanceof Error ? err.message : "Typesense health check failed",
      }
    }
  }
}
