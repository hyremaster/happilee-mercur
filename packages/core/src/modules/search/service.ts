import { createHash } from "node:crypto"

import { Context } from "@medusajs/framework/types"
import { InjectManager, MedusaContext, MedusaService } from "@medusajs/framework/utils"
import {
  SEARCH_PRICE_BUCKETS,
  SEARCH_RATING_BUCKETS,
  SearchAnalyticsEntry,
  SearchAnalyticsResult,
  SearchAnalyticsTotals,
  SearchBranchStockDocument,
  SearchFacetGroup,
  SearchHealthResult,
  SearchPickInput,
  SearchPickResult,
  SearchProductDocument,
  SearchProductFilters,
  SearchProductHit,
  SearchProductsInput,
  SearchProductsResult,
  SearchSortOption,
  SearchStockState,
  SearchSuggestResult,
  SearchSuggestionEntityDocument,
  SearchTrendingCandidate,
  SearchTrendingOverview,
  SearchTrendingTermDTO,
} from "@mercurjs/types"

import {
  SearchOverride,
  SearchQueryStat,
  SearchSynonym,
  SearchTrendingTerm,
  SearchTrendSignal,
} from "./models"
import {
  branchStockCollectionFor,
  buildBranchStockSchema,
  buildCollectionNames,
  buildProductsSchema,
  buildSuggestionEntitiesSchema,
  buildVersionedPair,
  DEFAULT_PHARMACY_SYNONYMS,
  isOwnVersionedCollection,
  PRODUCTS_SCHEMA_ADDED_FIELDS,
  SearchCollectionNames,
} from "./utils/schemas"
import {
  CurationRule,
  normalizeSearchText,
  pickDidYouMean,
  resolveCuration,
  SynonymGroup,
} from "./utils/text"
import {
  escapeTypesenseFilterValue,
  formatTypesenseFilterList,
  TypesenseClient,
  TypesenseCollectionResponse,
  TypesenseHighlight,
  TypesenseHttpError,
  TypesenseImportResult,
  TypesenseMultiSearchItem,
  TypesenseSearchHit,
  TypesenseSearchResponse,
} from "./utils/typesense-client"
import {
  isSensitiveTrendingTerm,
  TREND_SIGNAL_RETENTION_DAYS,
  TRENDING_HALF_LIFE_DAYS,
  TRENDING_LIMIT,
  TRENDING_MIN_DAYS,
  TRENDING_MIN_SHOPPERS,
  TRENDING_WINDOW_DAYS,
  trendingLabelFromHighlights,
  trendingTermKey,
  TYPEAHEAD_MIN_SHOPPERS,
} from "./utils/trending"

export interface SearchModuleOptions {
  host?: string
  apiKey?: string
  collectionPrefix?: string
  searchTimeoutMs?: number
  writeTimeoutMs?: number
}

type SqlExecutor = { execute(sql: string, params?: unknown[]): Promise<unknown> }

const QUERY_BY =
  "title,brand,aliases,synonym_terms,composition,category_names,tags,form,therapeutic_class,skus,barcodes,variant_titles,description"
const QUERY_BY_WEIGHTS = "10,8,7,7,6,5,4,3,3,9,9,4,1"
const NUM_TYPOS = "2,2,1,1,2,1,1,1,1,0,0,1,1"
const INFIX =
  "fallback,fallback,fallback,off,fallback,off,off,off,off,always,off,off,off"

/** Fields returned for product hits (keeps responses small; joins are added per request). */
const PRODUCT_HIT_FIELDS = [
  "id",
  "title",
  "subtitle",
  "handle",
  "thumbnail",
  "brand",
  "brand_id",
  "brand_handle",
  "form",
  "therapeutic_class",
  "generic_category",
  "composition",
  "category_ids",
  "category_names",
  "tags",
  "price_min",
  "price_max",
  "mrp_min",
  "discount_pct",
  "requires_prescription",
  "has_any_stock",
  "rating",
  "review_count",
]

/**
 * Facet fields whose filters are OR-ed within the field. Each gets its own
 * facet count query without its own filter, so selecting one brand still
 * shows the other brands (disjunctive faceting).
 */
const rangeFacet = (field: string, buckets: { label: string; min: number; max: number }[]) =>
  `${field}(${buckets.map((b) => `${b.label}:[${b.min},${b.max}]`).join(",")})`

const DISJUNCTIVE_FACETS: {
  field: string
  filterKey: keyof SearchProductFilters
  /** `facet_by` expression when it isn't the plain field (range facets). */
  facetBy?: string
}[] = [
  { field: "brand", filterKey: "brands" },
  { field: "form", filterKey: "forms" },
  { field: "category_ids", filterKey: "category_ids" },
  { field: "therapeutic_class", filterKey: "therapeutic_classes" },
  { field: "generic_category", filterKey: "generic_categories" },
  { field: "attributes_kv", filterKey: "attributes" },
  { field: "tags", filterKey: "tags" },
  {
    field: "price_min",
    filterKey: "price_ranges",
    facetBy: rangeFacet("price_min", SEARCH_PRICE_BUCKETS),
  },
]

const facetExpression = (d: { field: string; facetBy?: string }) => d.facetBy ?? d.field

const STATIC_FACETS = ["discount_pct", rangeFacet("rating", SEARCH_RATING_BUCKETS)]

/** How long a process trusts its cached alias target and per-store rules. */
const ACTIVE_CACHE_TTL_MS = 30_000
const RULES_CACHE_TTL_MS = 30_000
const DID_YOU_MEAN_CACHE_TTL_MS = 5 * 60_000
const TRENDING_CACHE_TTL_MS = 5 * 60_000
/** Weight of a pick that added to cart, against a plain click. */
const ADD_TO_CART_WEIGHT = 1.5
const MAX_QUERY_LOG_LENGTH = 120
/** Filter values per delete request; keeps the DELETE query string short. */
const DELETE_ID_CHUNK = 50

function toStringArray(value: unknown): string[] {
  const arr = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { values?: unknown }).values)
      ? (value as { values: unknown[] }).values
      : []
  return arr.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size))
  }
  return out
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

/**
 * Restricts products to one branch's stock. A left join: a product with no stock row at the branch (a branch
 * linked after the last rebuild, or one that has no inventory yet) still matches and counts as out of stock.
 * Only `in_stock_only` needs a row, and it must show stock.
 */
function branchStockFilter(
  branchStockCollection: string,
  locationId: string,
  inStockOnly: boolean
): string {
  const loc = `location_id:=${escapeTypesenseFilterValue(locationId)}`
  return inStockOnly
    ? `$${branchStockCollection}(${loc} && availability_rank:>0)`
    : `(id:* || $${branchStockCollection}(${loc}))`
}

/** Stock at the branch the search was made for. No joined row means the branch has none. */
function extractJoinedStockState(
  doc: Record<string, unknown>,
  branchStockCollection: string
): SearchStockState {
  const joined = doc[branchStockCollection] as
    | { stock_state?: unknown }
    | { stock_state?: unknown }[]
    | undefined
  const first = Array.isArray(joined) ? joined[0] : joined
  const state = first?.stock_state
  if (state === "in_stock" || state === "low_stock" || state === "out_of_stock") {
    return state
  }
  return "out_of_stock"
}

function toProductHit(
  hit: TypesenseSearchHit<SearchProductDocument>,
  branchStockCollection: string | null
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
    stock_state: branchStockCollection
      ? extractJoinedStockState(doc, branchStockCollection)
      : null,
    rating: doc.rating ?? 0,
    review_count: doc.review_count ?? 0,
    highlights: toHighlightsMap(hit.highlights),
  }
}

function toFacetGroups(
  response: TypesenseSearchResponse<unknown>,
  onlyField?: string
): SearchFacetGroup[] {
  return (response.facet_counts ?? [])
    .filter((f) => !onlyField || f.field_name === onlyField)
    .map((f) => ({
      field: f.field_name,
      counts: (f.counts ?? []).map((c) => ({
        value: c.value,
        count: c.count,
        ...(c.highlighted ? { highlighted: c.highlighted } : {}),
      })),
    }))
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function sqlOf(manager: unknown): SqlExecutor {
  if (!manager || typeof (manager as SqlExecutor).execute !== "function") {
    throw new Error("Search module has no SQL entity manager.")
  }
  return manager as SqlExecutor
}

/** Anonymous shopper id, hashed per store: the raw browser id is never stored. */
function hashSession(sellerId: string, sessionId: string): string {
  return createHash("sha256").update(`${sellerId}:${sessionId}`).digest("hex").slice(0, 32)
}

type ActiveCollections = { products: string; branchStock: string; expiresAt: number }

export default class SearchModuleService extends MedusaService({
  SearchSynonym,
  SearchOverride,
  SearchQueryStat,
  SearchTrendSignal,
  SearchTrendingTerm,
}) {
  private readonly options_: SearchModuleOptions
  private client_: TypesenseClient | null = null
  private clientKey_ = ""
  private bootstrap_: Promise<void> | null = null
  private active_: ActiveCollections | null = null
  /** Products collection -> the branch stock collection its joins use. */
  private branchStockFor_ = new Map<string, string>()
  private readonly curationCache_ = new Map<string, { rules: CurationRule[]; expiresAt: number }>()
  private readonly didYouMeanCache_ = new Map<
    string,
    { candidates: { query: string; count: number }[]; expiresAt: number }
  >()
  private readonly trendingCache_ = new Map<
    string,
    { overview: SearchTrendingOverview; expiresAt: number }
  >()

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
      this.bootstrap_ = null
      this.active_ = null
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

  // ---------------------------------------------------------------------------
  // Collections: bootstrap once per process, then read the alias from a cache.
  // ---------------------------------------------------------------------------

  /**
   * Create missing collections, add new schema fields and remove rules older
   * builds stored collection-wide. Runs once per process (concurrent callers
   * share one promise); a failure lets the next caller retry.
   */
  async ensureCollections(force = false): Promise<string> {
    if (force) {
      this.bootstrap_ = null
    }
    if (!this.bootstrap_) {
      this.bootstrap_ = this.bootstrap().catch((err) => {
        this.bootstrap_ = null
        throw err
      })
    }
    await this.bootstrap_
    return (await this.getActiveCollections(true)).products
  }

  private async createIfMissing(
    client: TypesenseClient,
    create: () => Promise<unknown>
  ): Promise<void> {
    try {
      await create()
    } catch (err) {
      // Another process created it first.
      if (!(err instanceof TypesenseHttpError && err.status === 409)) {
        throw err
      }
    }
  }

  private async bootstrap(): Promise<void> {
    const client = this.requireClient()
    const names = this.getCollectionNames()

    let products = (await client.getAlias(names.productsAlias))?.collection_name ?? null
    if (!products) {
      if (!(await client.getCollection(names.productsInitial))) {
        await this.createIfMissing(client, () =>
          client.createCollection(buildProductsSchema(names.productsInitial))
        )
      }
      products = (await client.upsertAlias(names.productsAlias, names.productsInitial))
        .collection_name
    } else {
      const existing = await client.getCollection(products)
      if (!existing) {
        await this.createIfMissing(client, () =>
          client.createCollection(buildProductsSchema(products as string))
        )
      } else {
        const have = new Set(existing.fields.map((f) => f.name))
        const missing = PRODUCTS_SCHEMA_ADDED_FIELDS.filter((f) => !have.has(f.name))
        if (missing.length) {
          await client.addCollectionFields(products, missing)
        }
      }
    }

    const branchStock = await this.resolveBranchStock(products)
    if (!(await client.getCollection(branchStock))) {
      await this.createIfMissing(client, () =>
        client.createCollection(buildBranchStockSchema(branchStock, products as string))
      )
    }

    if (!(await client.getCollection(names.suggestionEntities))) {
      await this.createIfMissing(client, () =>
        client.createCollection(buildSuggestionEntitiesSchema(names.suggestionEntities))
      )
    }

    await this.removeLegacyEngineRules(client, products)
    this.active_ = { products, branchStock, expiresAt: Date.now() + ACTIVE_CACHE_TTL_MS }
  }

  /**
   * Earlier builds wrote store synonyms/overrides collection-wide (shared by
   * every store on Typesense v29) and created shared analytics rules. Remove
   * them so no store's old rules reach another store.
   */
  private async removeLegacyEngineRules(
    client: TypesenseClient,
    productsCollection: string
  ): Promise<void> {
    const names = this.getCollectionNames()
    const synonyms = await client.listSynonyms(productsCollection).catch(() => [])
    for (const s of synonyms) {
      await client.deleteSynonym(productsCollection, s.id).catch(() => undefined)
    }
    const overrides = await client.listOverrides(productsCollection).catch(() => [])
    for (const o of overrides) {
      await client.deleteOverride(productsCollection, o.id).catch(() => undefined)
    }
    for (const rule of names.legacyAnalyticsRules) {
      await client.deleteAnalyticsRule(rule).catch(() => undefined)
    }
    for (const col of names.legacyAnalyticsCollections) {
      await client.deleteCollection(col).catch(() => undefined)
    }
  }

  /**
   * Branch stock collection for a products collection. Re-indexes build a
   * `product_branch_stock_v<n>` next to each `products_v<n>`, but earlier
   * builds named products `products_v<timestamp>` and kept one shared
   * `product_branch_stock`. Use that shared one when no paired collection
   * exists, so joins keep working until the next full re-index.
   */
  private async resolveBranchStock(products: string, timeoutMs?: number): Promise<string> {
    const cached = this.branchStockFor_.get(products)
    if (cached) {
      return cached
    }
    const names = this.getCollectionNames()
    const paired = branchStockCollectionFor(names, products)
    let resolved = paired
    if (paired !== names.legacyBranchStock) {
      const client = this.requireClient()
      const pairedExists = await client.getCollection(paired, timeoutMs)
      if (!pairedExists && (await client.getCollection(names.legacyBranchStock, timeoutMs))) {
        resolved = names.legacyBranchStock
      }
    }
    this.branchStockFor_.set(products, resolved)
    return resolved
  }

  /**
   * The products collection behind the alias and its branch stock collection.
   * Cached per process; reads use the short search timeout, never admin writes.
   */
  async getActiveCollections(
    forceRefresh = false
  ): Promise<{ products: string; branchStock: string }> {
    if (!forceRefresh && this.active_ && this.active_.expiresAt > Date.now()) {
      return { products: this.active_.products, branchStock: this.active_.branchStock }
    }
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const alias = await client.getAlias(
      names.productsAlias,
      this.resolveConfig().searchTimeoutMs
    )
    if (!alias?.collection_name) {
      if (!this.bootstrap_) {
        await this.ensureCollections()
        return this.getActiveCollections()
      }
      throw new Error(`Search alias "${names.productsAlias}" is missing.`)
    }
    const products = alias.collection_name
    const branchStock = await this.resolveBranchStock(
      products,
      this.resolveConfig().searchTimeoutMs
    )
    this.active_ = { products, branchStock, expiresAt: Date.now() + ACTIVE_CACHE_TTL_MS }
    return { products, branchStock }
  }

  /**
   * A 404 from Typesense means a collection or alias we cached is gone (the
   * server was reset or someone deleted it). Forget the cache so the next call
   * bootstraps again instead of failing until the cache expires.
   */
  private forgetIfMissing(err: unknown): void {
    if (err instanceof TypesenseHttpError && err.status === 404) {
      this.bootstrap_ = null
      this.active_ = null
      this.branchStockFor_.clear()
    }
  }

  private async healing<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn()
    } catch (err) {
      this.forgetIfMissing(err)
      throw err
    }
  }

  /** Make sure collections exist (once), then return the active pair. */
  private async ready(): Promise<{ products: string; branchStock: string }> {
    if (!this.bootstrap_) {
      await this.ensureCollections()
    } else {
      await this.bootstrap_
    }
    return this.getActiveCollections()
  }

  // ---------------------------------------------------------------------------
  // Full re-index: build a products + branch stock pair, then switch.
  // ---------------------------------------------------------------------------

  async createNextCollectionPair(): Promise<{ products: string; branchStock: string }> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    await this.ready()
    const pair = buildVersionedPair(names, Date.now())
    await client.createCollection(buildProductsSchema(pair.products))
    await client.createCollection(buildBranchStockSchema(pair.branchStock, pair.products))
    return pair
  }

  /** Point the alias at `pair.products`. The previous pair stays until `dropCollectionPair`. */
  async switchToCollectionPair(pair: {
    products: string
    branchStock: string
  }): Promise<{ products: string; branchStock: string } | null> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const previous = (await client.getAlias(names.productsAlias))?.collection_name ?? null
    await client.upsertAlias(names.productsAlias, pair.products)
    this.active_ = { ...pair, expiresAt: Date.now() + ACTIVE_CACHE_TTL_MS }
    if (!previous || previous === pair.products) {
      return null
    }
    return { products: previous, branchStock: await this.resolveBranchStock(previous) }
  }

  async dropCollectionPair(pair: { products: string; branchStock: string }): Promise<void> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const active = (await client.getAlias(names.productsAlias))?.collection_name
    if (active === pair.products) {
      return
    }
    // Branch stock first: it references the products collection.
    await client.deleteCollection(pair.branchStock)
    await client.deleteCollection(pair.products)
  }

  /**
   * Remove this prefix's products/branch stock collections that the alias
   * doesn't use (left by failed or interrupted re-indexes). Other prefixes'
   * collections are never touched.
   */
  async sweepOrphanCollections(keep: string[] = []): Promise<string[]> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const { products, branchStock } = await this.getActiveCollections(true)
    const protectedNames = new Set([products, branchStock, ...keep])
    const all = await client.listCollections()
    const removed: string[] = []
    const candidates = all
      .map((c) => c.name)
      .filter((n) => isOwnVersionedCollection(names, n) && !protectedNames.has(n))
      // Branch stock collections reference products collections: delete them first.
      .sort((a, b) => Number(b.includes("branch_stock")) - Number(a.includes("branch_stock")))
    for (const name of candidates) {
      await client.deleteCollection(name)
      removed.push(name)
    }
    return removed
  }

  // ---------------------------------------------------------------------------
  // Document writes
  // ---------------------------------------------------------------------------

  async upsertProducts(
    documents: SearchProductDocument[],
    targetCollection?: string
  ): Promise<TypesenseImportResult> {
    return this.healing(() => this.upsertProductsImpl(documents, targetCollection))
  }

  private async upsertProductsImpl(
    documents: SearchProductDocument[],
    targetCollection?: string
  ): Promise<TypesenseImportResult> {
    const client = this.getClient()
    if (!client || !documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const collection = targetCollection ?? (await this.ready()).products
    return client.importDocuments(collection, documents, "upsert")
  }

  /** Partial update (`action=update`); documents that don't exist are skipped. */
  async updateProductFields(
    documents: (Pick<SearchProductDocument, "id"> & Partial<SearchProductDocument>)[]
  ): Promise<TypesenseImportResult> {
    return this.healing(() => this.updateProductFieldsImpl(documents))
  }

  private async updateProductFieldsImpl(
    documents: (Pick<SearchProductDocument, "id"> & Partial<SearchProductDocument>)[]
  ): Promise<TypesenseImportResult> {
    const client = this.getClient()
    if (!client || !documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const { products } = await this.ready()
    return client.importDocuments(products, documents, "update")
  }

  async upsertBranchStock(
    documents: SearchBranchStockDocument[],
    targetCollection?: string
  ): Promise<TypesenseImportResult> {
    return this.healing(() => this.upsertBranchStockImpl(documents, targetCollection))
  }

  private async upsertBranchStockImpl(
    documents: SearchBranchStockDocument[],
    targetCollection?: string
  ): Promise<TypesenseImportResult> {
    const client = this.getClient()
    if (!client || !documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const collection = targetCollection ?? (await this.ready()).branchStock
    return client.importDocuments(collection, documents, "upsert")
  }

  async deleteProducts(
    ids: string[],
    target?: { products: string; branchStock: string }
  ): Promise<void> {
    return this.healing(() => this.deleteProductsImpl(ids, target))
  }

  private async deleteProductsImpl(
    ids: string[],
    target?: { products: string; branchStock: string }
  ): Promise<void> {
    const client = this.getClient()
    if (!client || !ids.length) {
      return
    }
    const pair = target ?? (await this.ready())
    for (const batch of chunk([...new Set(ids)], DELETE_ID_CHUNK)) {
      // Branch stock rows reference products: remove them first.
      await client.deleteByFilter(
        pair.branchStock,
        `product_id:=${formatTypesenseFilterList(batch)}`
      )
      await client.deleteByFilter(pair.products, `id:=${formatTypesenseFilterList(batch)}`)
    }
  }

  /**
   * Remove one store's documents written before `cutoffSec` (products by
   * `indexed_at`, branch stock by `updated_at`). Used after a per-store
   * re-index has upserted fresh documents, so the store never goes empty.
   */
  async deleteStaleSellerDocuments(sellerId: string, cutoffSec: number): Promise<void> {
    return this.healing(() => this.deleteStaleSellerDocumentsImpl(sellerId, cutoffSec))
  }

  private async deleteStaleSellerDocumentsImpl(sellerId: string, cutoffSec: number): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const { products, branchStock } = await this.ready()
    const seller = `seller_id:=${escapeTypesenseFilterValue(sellerId)}`
    await client.deleteByFilter(branchStock, `${seller} && updated_at:<${cutoffSec}`)
    await client.deleteByFilter(products, `${seller} && indexed_at:<${cutoffSec}`)
  }

  async replaceSuggestionEntitiesForSeller(
    sellerId: string,
    documents: SearchSuggestionEntityDocument[]
  ): Promise<void> {
    return this.healing(() => this.replaceSuggestionEntitiesForSellerImpl(sellerId, documents))
  }

  private async replaceSuggestionEntitiesForSellerImpl(
    sellerId: string,
    documents: SearchSuggestionEntityDocument[]
  ): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const names = this.getCollectionNames()
    await this.ready()
    const keepIds = new Set(documents.map((d) => d.id))
    if (documents.length) {
      await client.importDocuments(names.suggestionEntities, documents, "upsert")
    }
    // Upsert first, then remove entities that no longer exist (no empty window).
    const existingIds = await this.listDocumentIds(
      names.suggestionEntities,
      `seller_id:=${escapeTypesenseFilterValue(sellerId)}`,
      "name"
    )
    const stale = existingIds.filter((id) => !keepIds.has(id))
    for (const batch of chunk(stale, DELETE_ID_CHUNK)) {
      await client.deleteByFilter(
        names.suggestionEntities,
        `id:=${formatTypesenseFilterList(batch)}`
      )
    }
  }

  /** Remove every document of a store (suspended or terminated store). */
  async deleteSellerDocuments(sellerId: string): Promise<void> {
    return this.healing(() => this.deleteSellerDocumentsImpl(sellerId))
  }

  private async deleteSellerDocumentsImpl(sellerId: string): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const names = this.getCollectionNames()
    const { products, branchStock } = await this.ready()
    const filter = `seller_id:=${escapeTypesenseFilterValue(sellerId)}`
    await client.deleteByFilter(branchStock, filter)
    await client.deleteByFilter(products, filter)
    await client.deleteByFilter(names.suggestionEntities, filter)
  }

  /** Set the store status on every document of the store without a re-index. */
  async updateSellerStatus(sellerId: string, status: string): Promise<void> {
    return this.healing(() => this.updateSellerStatusImpl(sellerId, status))
  }

  private async updateSellerStatusImpl(sellerId: string, status: string): Promise<void> {
    const client = this.getClient()
    if (!client) {
      return
    }
    const { products } = await this.ready()
    const ids = await this.listDocumentIds(
      products,
      `seller_id:=${escapeTypesenseFilterValue(sellerId)}`,
      "title"
    )
    await client.importDocuments(
      products,
      ids.map((id) => ({ id, seller_status: status.toLowerCase() })),
      "update"
    )
  }

  /** Every document id matching `filterBy`, paging 250 at a time. */
  private async listDocumentIds(
    collection: string,
    filterBy: string,
    queryBy: string
  ): Promise<string[]> {
    const client = this.requireClient()
    const ids: string[] = []
    for (let page = 1; ; page++) {
      const res = await client.search<{ id: string }>(collection, {
        q: "*",
        query_by: queryBy,
        filter_by: filterBy,
        include_fields: "id",
        per_page: 250,
        page,
        enable_overrides: false,
        enable_analytics: false,
      })
      const batch = (res.hits ?? []).map((h) => h.document.id)
      ids.push(...batch)
      if (batch.length < 250) {
        return ids
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Per-store rules (Postgres is the source of truth; applied per request)
  // ---------------------------------------------------------------------------

  /** Active synonym groups per store, for index-time `synonym_terms`. */
  async listSynonymGroupsBySeller(sellerIds: string[]): Promise<Map<string, SynonymGroup[]>> {
    const out = new Map<string, SynonymGroup[]>()
    if (!sellerIds.length) {
      return out
    }
    const rows = await this.listSearchSynonyms(
      { seller_id: [...new Set(sellerIds)], is_active: true },
      { take: null }
    )
    for (const row of rows) {
      const groups = out.get(row.seller_id) ?? []
      groups.push({ root: row.root ?? null, terms: toStringArray(row.terms) })
      out.set(row.seller_id, groups)
    }
    return out
  }

  private async getCurationRules(sellerId: string): Promise<CurationRule[]> {
    const cached = this.curationCache_.get(sellerId)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.rules
    }
    const rows = await this.listSearchOverrides(
      { seller_id: sellerId, is_active: true },
      { take: null, order: { created_at: "ASC" } }
    )
    const rules: CurationRule[] = rows.map((row) => ({
      query: row.query,
      match_type: row.match_type === "contains" ? "contains" : "exact",
      pinned_product_ids: toStringArray(row.pinned_product_ids),
      hidden_product_ids: toStringArray(row.hidden_product_ids),
    }))
    this.curationCache_.set(sellerId, { rules, expiresAt: Date.now() + RULES_CACHE_TTL_MS })
    return rules
  }

  /** Drop this process's cached rules for a store after the store edits them. */
  invalidateSellerRules(sellerId: string): void {
    this.curationCache_.delete(sellerId)
  }

  async seedDefaultPharmacySynonyms(sellerId: string): Promise<number> {
    const existing = await this.listSearchSynonyms({ seller_id: sellerId }, { take: null })
    const existingKeys = new Set(existing.map((r) => r.synonym_key))
    const toCreate = DEFAULT_PHARMACY_SYNONYMS.filter((preset) => !existingKeys.has(preset.id))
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
    return toCreate.length
  }

  // ---------------------------------------------------------------------------
  // Query log (per store, Postgres)
  // ---------------------------------------------------------------------------

  /** Count one search for the store. Only first pages of real queries are logged. */
  @InjectManager()
  async recordSearchQuery(
    sellerId: string,
    query: string,
    found: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const q = normalizeSearchText(query).slice(0, MAX_QUERY_LOG_LENGTH)
    if (q.length < 2) {
      return
    }
    const now = new Date()
    await sqlOf(sharedContext.manager).execute(
      `INSERT INTO search_query_stat (id, seller_id, query, day, search_count, nohit_count, last_searched_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, now(), now())
       ON CONFLICT (seller_id, query, day) DO UPDATE SET
         search_count = search_query_stat.search_count + 1,
         nohit_count = search_query_stat.nohit_count + EXCLUDED.nohit_count,
         last_searched_at = EXCLUDED.last_searched_at,
         updated_at = now()`,
      [
        `srchqs_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
        sellerId,
        q,
        utcDay(now),
        found > 0 ? 0 : 1,
        now,
      ]
    )
  }

  /** Delete query statistics older than `days`. Returns rows removed. */
  @InjectManager()
  async pruneQueryStats(
    days: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<number> {
    const cutoff = utcDay(new Date(Date.now() - days * 86_400_000))
    const res = (await sqlOf(sharedContext.manager).execute(
      `DELETE FROM search_query_stat WHERE day < ? RETURNING id`,
      [cutoff]
    )) as unknown[]
    return Array.isArray(res) ? res.length : 0
  }

  @InjectManager()
  async getAnalytics(
    sellerId: string,
    limit = 25,
    windowDays = 30,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SearchAnalyticsResult> {
    const since = utcDay(new Date(Date.now() - windowDays * 86_400_000))
    const db = sqlOf(sharedContext.manager)
    const popular = (await db.execute(
      `SELECT query, SUM(search_count)::int AS count
         FROM search_query_stat
        WHERE seller_id = ? AND day >= ? AND deleted_at IS NULL
        GROUP BY query
       HAVING SUM(search_count) > SUM(nohit_count)
        ORDER BY count DESC, query ASC
        LIMIT ?`,
      [sellerId, since, limit]
    )) as { query: string; count: number }[]
    const nohits = (await db.execute(
      `SELECT query, SUM(nohit_count)::int AS count
         FROM search_query_stat
        WHERE seller_id = ? AND day >= ? AND deleted_at IS NULL
        GROUP BY query
       HAVING SUM(nohit_count) > 0
        ORDER BY count DESC, query ASC
        LIMIT ?`,
      [sellerId, since, limit]
    )) as { query: string; count: number }[]
    const toEntries = (rows: { query: string; count: number }[]): SearchAnalyticsEntry[] =>
      rows.map((r) => ({ query: String(r.query), count: Number(r.count) }))

    // The period of the same length just before, for the change shown beside each figure.
    const prevSince = utcDay(new Date(Date.now() - 2 * windowDays * 86_400_000))
    const previousByQuery = new Map<string, number>()
    if (popular.length) {
      const rows = (await db.execute(
        `SELECT query, SUM(search_count)::int AS count
           FROM search_query_stat
          WHERE seller_id = ? AND day >= ? AND day < ? AND deleted_at IS NULL
            AND query IN (${popular.map(() => "?").join(", ")})
          GROUP BY query`,
        [sellerId, prevSince, since, ...popular.map((r) => r.query)]
      )) as { query: string; count: number }[]
      for (const r of rows) previousByQuery.set(String(r.query), Number(r.count))
    }

    const totals = async (from: string, to: string | null): Promise<SearchAnalyticsTotals> => {
      const [row] = (await db.execute(
        `SELECT COALESCE(SUM(search_count), 0)::int AS searches, COALESCE(SUM(nohit_count), 0)::int AS nohits
           FROM search_query_stat
          WHERE seller_id = ? AND day >= ? ${to ? "AND day < ?" : ""} AND deleted_at IS NULL`,
        to ? [sellerId, from, to] : [sellerId, from]
      )) as { searches: number; nohits: number }[]
      return { searches: Number(row?.searches ?? 0), nohits: Number(row?.nohits ?? 0), pickers: null }
    }
    // Picks are kept for TREND_SIGNAL_RETENTION_DAYS; a period reaching past that has no count.
    const pickers = async (from: string, to: string | null, reachDays: number): Promise<number | null> => {
      if (reachDays > TREND_SIGNAL_RETENTION_DAYS) return null
      const [row] = (await db.execute(
        `SELECT COUNT(DISTINCT session_hash)::int AS pickers
           FROM search_trend_signal
          WHERE seller_id = ? AND day >= ? ${to ? "AND day < ?" : ""} AND deleted_at IS NULL`,
        to ? [sellerId, from, to] : [sellerId, from]
      )) as { pickers: number }[]
      return Number(row?.pickers ?? 0)
    }
    const current = await totals(since, null)
    current.pickers = await pickers(since, null, windowDays)
    const previous = await totals(prevSince, since)
    previous.pickers = await pickers(prevSince, since, 2 * windowDays)

    return {
      popular_queries: toEntries(popular).map((e) => ({ ...e, previous_count: previousByQuery.get(e.query) ?? 0 })),
      nohits_queries: toEntries(nohits),
      window_days: windowDays,
      summary: { current, previous },
    }
  }

  // ---------------------------------------------------------------------------
  // Trending searches (per store): vendor pins + terms shoppers picked
  // products for. Labels are always the product's own matched words.
  // ---------------------------------------------------------------------------

  /**
   * Count one search pick. The term is worked out here from the product's own
   * text that the query matched, so typos never become trending terms. A pick
   * whose product isn't in this store, or whose visible text didn't match the
   * query, isn't counted.
   */
  async recordSearchPick(input: SearchPickInput): Promise<SearchPickResult> {
    const query = normalizeSearchText(input.query).slice(0, MAX_QUERY_LOG_LENGTH)
    if (query.length < 2 || !this.isEnabled()) {
      return { recorded: false, label: null }
    }
    const match = await this.healing(() =>
      this.matchPickedProduct(input.seller_id, query, input.product_id)
    )
    if (!match) {
      return { recorded: false, label: null }
    }
    await this.saveTrendSignal({
      seller_id: input.seller_id,
      session_hash: hashSession(input.seller_id, input.session_id),
      term_key: trendingTermKey(match.label),
      label: match.label,
      day: utcDay(input.at ?? new Date()),
      action: input.action,
      product_id: input.product_id,
      is_sensitive: match.sensitive,
    })
    return { recorded: true, label: match.label }
  }

  private async matchPickedProduct(
    sellerId: string,
    query: string,
    productId: string
  ): Promise<{ label: string; sensitive: boolean } | null> {
    const client = this.requireClient()
    const { products } = await this.ready()
    const res = await client.search<SearchProductDocument>(products, {
      q: query,
      query_by: "title,brand,aliases,synonym_terms,composition,category_names",
      num_typos: "2,2,1,1,2,1",
      infix: "fallback,fallback,fallback,off,fallback,off",
      filter_by: `seller_id:=${escapeTypesenseFilterValue(sellerId)} && seller_status:=open && id:=${escapeTypesenseFilterValue(productId)}`,
      include_fields:
        "id,title,brand,brand_handle,composition,category_names,therapeutic_class,generic_category",
      highlight_fields: "title,brand,composition,category_names",
      per_page: 1,
      enable_overrides: false,
      enable_analytics: false,
    })
    const hit = res.hits?.[0]
    if (!hit) {
      return null
    }
    const doc = hit.document
    const label = trendingLabelFromHighlights(hit.highlights, doc)
    if (!label) {
      return null
    }
    const related = [
      doc.title,
      doc.therapeutic_class,
      doc.generic_category,
      ...(Array.isArray(doc.category_names) ? doc.category_names : []),
    ].filter((v): v is string => typeof v === "string")
    return { label, sensitive: isSensitiveTrendingTerm(label, related) }
  }

  @InjectManager()
  private async saveTrendSignal(
    row: {
      seller_id: string
      session_hash: string
      term_key: string
      label: string
      day: string
      action: SearchPickInput["action"]
      product_id: string
      is_sensitive: boolean
    },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    // One row per store, shopper, term and day: repeat picks don't add weight.
    await sqlOf(sharedContext.manager).execute(
      `INSERT INTO search_trend_signal (id, seller_id, session_hash, term_key, label, day, action, product_id, is_sensitive, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, now(), now())
       ON CONFLICT (seller_id, session_hash, term_key, day) DO UPDATE SET
         action = CASE WHEN EXCLUDED.action = 'add_to_cart' THEN 'add_to_cart' ELSE search_trend_signal.action END,
         label = EXCLUDED.label,
         product_id = EXCLUDED.product_id,
         is_sensitive = search_trend_signal.is_sensitive OR EXCLUDED.is_sensitive,
         updated_at = now()`,
      [
        `srchts_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
        row.seller_id,
        row.session_hash,
        row.term_key,
        row.label,
        row.day,
        row.action,
        row.product_id,
        row.is_sensitive,
      ]
    )
  }

  /** Delete picks older than `days`. Returns rows removed. */
  @InjectManager()
  async pruneTrendSignals(
    days: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<number> {
    const cutoff = utcDay(new Date(Date.now() - days * 86_400_000))
    const res = (await sqlOf(sharedContext.manager).execute(
      `DELETE FROM search_trend_signal WHERE day < ? RETURNING id`,
      [cutoff]
    )) as unknown[]
    return Array.isArray(res) ? res.length : 0
  }

  @InjectManager()
  private async listTrendCandidates(
    sellerId: string,
    now: Date,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<(SearchTrendingCandidate & { sensitive: boolean })[]> {
    const today = utcDay(now)
    const since = utcDay(new Date(now.getTime() - (TRENDING_WINDOW_DAYS - 1) * 86_400_000))
    const rows = (await sqlOf(sharedContext.manager).execute(
      `SELECT term_key,
              (array_agg(label ORDER BY updated_at DESC))[1] AS label,
              COUNT(DISTINCT session_hash)::int AS shoppers,
              COUNT(DISTINCT day)::int AS days,
              SUM(
                power(0.5, GREATEST(0, (?::date - day::date))::float / ?::float)
                * CASE WHEN action = 'add_to_cart' THEN ?::float ELSE 1.0 END
              )::float AS score,
              bool_or(is_sensitive) AS sensitive
         FROM search_trend_signal
        WHERE seller_id = ? AND day >= ? AND day <= ? AND deleted_at IS NULL
        GROUP BY term_key
        ORDER BY score DESC, term_key ASC
        LIMIT 100`,
      [today, TRENDING_HALF_LIFE_DAYS, ADD_TO_CART_WEIGHT, sellerId, since, today]
    )) as {
      term_key: string
      label: string
      shoppers: number
      days: number
      score: number
      sensitive: boolean
    }[]
    return rows.map((r) => ({
      term_key: String(r.term_key),
      label: String(r.label),
      shoppers: Number(r.shoppers),
      days: Number(r.days),
      score: Math.round(Number(r.score) * 100) / 100,
      sensitive: Boolean(r.sensitive),
      excluded: null,
    }))
  }

  /**
   * The store's trending searches with everything behind them: vendor pins
   * and hides, and each automatic term with why it is or isn't shown.
   */
  async getTrendingOverview(sellerId: string, now = new Date()): Promise<SearchTrendingOverview> {
    const [terms, candidates] = await Promise.all([
      this.listSearchTrendingTerms({ seller_id: sellerId }, { take: null }),
      this.listTrendCandidates(sellerId, now),
    ])
    const toDto = (t: (typeof terms)[number]): SearchTrendingTermDTO => ({
      id: t.id,
      seller_id: t.seller_id,
      label: t.label,
      term_key: t.term_key,
      mode: t.mode,
      rank: t.rank,
      created_at: t.created_at,
    })
    const byRank = (a: SearchTrendingTermDTO, b: SearchTrendingTermDTO) =>
      a.rank - b.rank || String(a.created_at).localeCompare(String(b.created_at))
    const pinned = terms.filter((t) => t.mode === "pinned").map(toDto).sort(byRank)
    const hidden = terms.filter((t) => t.mode === "hidden").map(toDto).sort(byRank)
    const hiddenKeys = new Set(hidden.map((t) => t.term_key))
    const pinnedKeys = new Set(pinned.map((t) => t.term_key))

    const judged: SearchTrendingCandidate[] = candidates.map(({ sensitive, ...c }) => ({
      ...c,
      excluded: hiddenKeys.has(c.term_key)
        ? "hidden"
        : sensitive
          ? "sensitive"
          : c.shoppers < TRENDING_MIN_SHOPPERS
            ? "too_few_shoppers"
            : c.days < TRENDING_MIN_DAYS
              ? "too_few_days"
              : null,
    }))
    const automatic = judged
      .filter((c) => c.excluded === null && !pinnedKeys.has(c.term_key))
      .map((c) => c.label)
    return {
      trending: [...pinned.map((t) => t.label), ...automatic].slice(0, TRENDING_LIMIT),
      pinned,
      hidden,
      candidates: judged,
      window_days: TRENDING_WINDOW_DAYS,
      min_shoppers: TRENDING_MIN_SHOPPERS,
      min_days: TRENDING_MIN_DAYS,
    }
  }

  private async cachedTrending(sellerId: string): Promise<SearchTrendingOverview> {
    const cached = this.trendingCache_.get(sellerId)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.overview
    }
    const overview = await this.getTrendingOverview(sellerId)
    this.trendingCache_.set(sellerId, { overview, expiresAt: Date.now() + TRENDING_CACHE_TTL_MS })
    return overview
  }

  invalidateSellerTrending(sellerId: string): void {
    this.trendingCache_.delete(sellerId)
  }

  /** What the storefront shows for an empty search box. Empty when there's nothing real. */
  async listTrending(sellerId: string): Promise<string[]> {
    return (await this.cachedTrending(sellerId)).trending
  }

  /**
   * Trending terms for a typed prefix: pinned ones, then picked terms with a
   * few shoppers behind them. Hidden and sensitive terms never show.
   */
  async listTrendingForPrefix(sellerId: string, prefix: string, limit = 3): Promise<string[]> {
    const p = trendingTermKey(prefix)
    if (p.length < 2) {
      return []
    }
    const overview = await this.cachedTrending(sellerId)
    const starts = (key: string) =>
      key !== p && (key.startsWith(p) || key.split(" ").some((w) => w.startsWith(p)))
    const pinned = overview.pinned.filter((t) => starts(t.term_key))
    const pinnedKeys = new Set(pinned.map((t) => t.term_key))
    const picked = overview.candidates.filter(
      (c) =>
        starts(c.term_key) &&
        !pinnedKeys.has(c.term_key) &&
        c.excluded !== "hidden" &&
        c.excluded !== "sensitive" &&
        c.shoppers >= TYPEAHEAD_MIN_SHOPPERS
    )
    return [...pinned.map((t) => t.label), ...picked.map((c) => c.label)].slice(0, limit)
  }

  @InjectManager()
  private async didYouMeanCandidates(
    sellerId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ query: string; count: number }[]> {
    const cached = this.didYouMeanCache_.get(sellerId)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.candidates
    }
    const since = utcDay(new Date(Date.now() - 90 * 86_400_000))
    const rows = (await sqlOf(sharedContext.manager).execute(
      `SELECT query, SUM(search_count - nohit_count)::int AS count
         FROM search_query_stat
        WHERE seller_id = ? AND day >= ? AND deleted_at IS NULL
        GROUP BY query
       HAVING SUM(search_count) > SUM(nohit_count)
        ORDER BY count DESC
        LIMIT 500`,
      [sellerId, since]
    )) as { query: string; count: number }[]
    const candidates = rows.map((r) => ({ query: String(r.query), count: Number(r.count) }))
    this.didYouMeanCache_.set(sellerId, {
      candidates,
      expiresAt: Date.now() + DID_YOU_MEAN_CACHE_TTL_MS,
    })
    return candidates
  }

  // ---------------------------------------------------------------------------
  // Storefront search
  // ---------------------------------------------------------------------------

  private buildFilterClauses(
    input: SearchProductsInput,
    branchStockCollection: string,
    omitKey?: keyof SearchProductFilters
  ): string[] {
    const clauses: string[] = [
      `seller_id:=${escapeTypesenseFilterValue(input.seller_id)}`,
      `seller_status:=open`,
    ]

    const f = input.filters
    const list = (key: keyof SearchProductFilters, field: string) => {
      const values = f?.[key]
      if (key !== omitKey && Array.isArray(values) && values.length) {
        clauses.push(`${field}:=${formatTypesenseFilterList(values as string[])}`)
      }
    }
    list("category_ids", "category_ids")
    list("brands", "brand")
    list("brand_ids", "brand_id")
    list("forms", "form")
    list("therapeutic_classes", "therapeutic_class")
    list("generic_categories", "generic_category")
    list("tags", "tags")
    list("attributes", "attributes_kv")

    if (omitKey !== "price_ranges" && f?.price_ranges?.length) {
      const ranges = SEARCH_PRICE_BUCKETS.filter((b) => f.price_ranges?.includes(b.label)).map(
        (b) => `(price_min:>=${b.min} && price_min:<${b.max})`
      )
      if (ranges.length) {
        clauses.push(`(${ranges.join(" || ")})`)
      }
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
    if (typeof f?.rating_min === "number" && Number.isFinite(f.rating_min)) {
      clauses.push(`rating:>=${f.rating_min}`)
    }
    if (typeof f?.requires_prescription === "boolean") {
      clauses.push(`requires_prescription:=${f.requires_prescription}`)
    }

    if (input.location_id) {
      clauses.push(branchStockFilter(branchStockCollection, input.location_id, Boolean(f?.in_stock_only)))
    } else if (f?.in_stock_only) {
      clauses.push(`has_any_stock:=true`)
    }

    return clauses
  }

  private buildSortExpression(
    sort: SearchSortOption,
    hasQuery: boolean,
    locationId: string | null | undefined,
    branchStockCollection: string
  ): string {
    // Every sort lists what the shopper can buy first (Typesense allows three sort fields).
    const availabilityPrefix = locationId
      ? `$${branchStockCollection}(availability_rank:desc)`
      : `has_any_stock:desc`

    switch (sort) {
      case "price_asc":
        return `${availabilityPrefix},price_min:asc,popularity_score:desc`
      case "price_desc":
        return `${availabilityPrefix},price_min:desc,popularity_score:desc`
      case "discount_desc":
        return `${availabilityPrefix},discount_pct:desc,popularity_score:desc`
      case "newest":
        return `${availabilityPrefix},created_at:desc`
      case "popularity":
        return `${availabilityPrefix},popularity_score:desc`
      case "rating":
        return `${availabilityPrefix},rating:desc,review_count:desc`
      case "relevance":
      default:
        return hasQuery
          ? `${availabilityPrefix},_text_match:desc,popularity_score:desc`
          : `${availabilityPrefix},popularity_score:desc,created_at:desc`
    }
  }

  private buildSearches(
    input: SearchProductsInput,
    collections: { products: string; branchStock: string },
    useLocation: boolean,
    curation: { pinned: string[]; hidden: string[] }
  ): { searches: TypesenseMultiSearchItem[]; facetFields: string[] } {
    const effective: SearchProductsInput = useLocation ? input : { ...input, location_id: null }
    const queryText = (input.query ?? "").trim()
    const hasQuery = queryText.length > 0 && queryText !== "*"
    const page = Math.max(1, Math.floor(input.page ?? 1))
    const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 20)))
    const sort: SearchSortOption = input.sort ?? "relevance"
    const branch = collections.branchStock

    const includeFields = [
      ...PRODUCT_HIT_FIELDS,
      ...(effective.location_id ? [`$${branch}(stock_state,availability_rank)`] : []),
    ].join(",")

    const common = {
      collection: collections.products,
      q: hasQuery ? queryText : "*",
      query_by: QUERY_BY,
      query_by_weights: QUERY_BY_WEIGHTS,
      num_typos: NUM_TYPOS,
      infix: INFIX,
      drop_tokens_threshold: 1,
      typo_tokens_threshold: 1,
      enable_overrides: false,
      enable_analytics: false,
      filter_curated_hits: true,
    }

    // Disjunctive fields: their own counts come from a separate query below.
    const selected = DISJUNCTIVE_FACETS.filter((d) => {
      const v = input.filters?.[d.filterKey]
      return Array.isArray(v) && v.length > 0
    })
    const selectedFields = new Set(selected.map((d) => d.field))
    const mainFacetFields = [
      ...DISJUNCTIVE_FACETS.filter((d) => !selectedFields.has(d.field)).map(facetExpression),
      ...STATIC_FACETS,
    ]

    const main: TypesenseMultiSearchItem = {
      ...common,
      filter_by: this.buildFilterClauses(effective, branch).join(" && "),
      sort_by: this.buildSortExpression(sort, hasQuery, effective.location_id, branch),
      facet_by: mainFacetFields.join(","),
      max_facet_values: 50,
      page,
      per_page: limit,
      include_fields: includeFields,
      highlight_fields: "title,brand,composition",
      ...(input.facet_query?.trim() ? { facet_query: input.facet_query.trim() } : {}),
      ...(hasQuery && curation.pinned.length
        ? { pinned_hits: curation.pinned.map((id, i) => `${id}:${i + 1}`).join(",") }
        : {}),
      ...(hasQuery && curation.hidden.length ? { hidden_hits: curation.hidden.join(",") } : {}),
    }

    const facetSearches: TypesenseMultiSearchItem[] = selected.map((d) => ({
      ...common,
      filter_by: this.buildFilterClauses(effective, branch, d.filterKey).join(" && "),
      facet_by: facetExpression(d),
      max_facet_values: 50,
      per_page: 0,
      ...(hasQuery && curation.hidden.length ? { hidden_hits: curation.hidden.join(",") } : {}),
    }))

    return { searches: [main, ...facetSearches], facetFields: selected.map((d) => d.field) }
  }

  async searchProducts(input: SearchProductsInput): Promise<SearchProductsResult> {
    return this.healing(() => this.searchProductsImpl(input))
  }

  private async searchProductsImpl(input: SearchProductsInput): Promise<SearchProductsResult> {
    const client = this.requireClient()
    const collections = await this.ready()

    const queryText = (input.query ?? "").trim()
    const hasQuery = queryText.length > 0 && queryText !== "*"
    const page = Math.max(1, Math.floor(input.page ?? 1))
    const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 20)))
    const curation = hasQuery
      ? resolveCuration(queryText, await this.getCurationRules(input.seller_id))
      : { pinned: [], hidden: [] }

    let useLocation = Boolean(input.location_id)
    let built = this.buildSearches(input, collections, useLocation, curation)
    let multi
    try {
      multi = await client.multiSearch(built.searches)
    } catch (err) {
      // A branch JOIN can fail while a re-index switches collections; search
      // without the branch so the storefront keeps working.
      if (!(useLocation && err instanceof TypesenseHttpError && err.status < 500)) {
        throw err
      }
      useLocation = false
      built = this.buildSearches(input, collections, useLocation, curation)
      multi = await client.multiSearch(built.searches)
    }

    const [mainRes, ...facetResults] = multi.results
    const branchForHits = useLocation ? collections.branchStock : null
    const products = (mainRes.hits ?? []).map((h) =>
      toProductHit(h as unknown as TypesenseSearchHit<SearchProductDocument>, branchForHits)
    )
    const count = mainRes.found ?? 0
    const facets: SearchFacetGroup[] = [
      ...toFacetGroups(mainRes),
      ...facetResults.flatMap((r, i) => toFacetGroups(r, built.facetFields[i])),
    ]

    let fallbackProducts: SearchProductHit[] | undefined
    let didYouMean: string | null | undefined
    if (count === 0 && hasQuery) {
      const storeFilter = `seller_id:=${escapeTypesenseFilterValue(input.seller_id)} && seller_status:=open`
      const [popularRes, candidatesRes] = await Promise.allSettled([
        client.multiSearch([
          {
            collection: collections.products,
            q: "*",
            query_by: "title",
            filter_by: storeFilter,
            sort_by: "has_any_stock:desc,popularity_score:desc",
            include_fields: PRODUCT_HIT_FIELDS.join(","),
            per_page: 8,
            enable_overrides: false,
            enable_analytics: false,
          },
          // The query without the shopper's filters: if it matches products,
          // the filters emptied the page, not a misspelling.
          {
            collection: collections.products,
            q: queryText,
            query_by: QUERY_BY,
            query_by_weights: QUERY_BY_WEIGHTS,
            num_typos: NUM_TYPOS,
            infix: INFIX,
            drop_tokens_threshold: 1,
            typo_tokens_threshold: 1,
            filter_by: storeFilter,
            per_page: 0,
            enable_overrides: false,
            enable_analytics: false,
          },
        ]),
        this.didYouMeanCandidates(input.seller_id),
      ])
      let queryMatchesProducts = false
      if (popularRes.status === "fulfilled") {
        fallbackProducts = (popularRes.value.results[0]?.hits ?? []).map((h) =>
          toProductHit(h as unknown as TypesenseSearchHit<SearchProductDocument>, null)
        )
        queryMatchesProducts = (popularRes.value.results[1]?.found ?? 0) > 0
      }
      didYouMean =
        candidatesRes.status === "fulfilled" && !queryMatchesProducts
          ? pickDidYouMean(queryText, candidatesRes.value)
          : null
    }

    return {
      products,
      count,
      page,
      limit,
      total_pages: count > 0 ? Math.ceil(count / limit) : 0,
      processing_time_ms: mainRes.search_time_ms ?? 0,
      query: queryText,
      facets,
      ...(fallbackProducts ? { fallback_products: fallbackProducts } : {}),
      ...(didYouMean !== undefined ? { did_you_mean: didYouMean } : {}),
      engine: "typesense",
    }
  }

  async suggest(
    sellerId: string,
    query: string,
    locationId?: string | null
  ): Promise<SearchSuggestResult> {
    return this.healing(() => this.suggestImpl(sellerId, query, locationId))
  }

  private async suggestImpl(
    sellerId: string,
    query: string,
    locationId?: string | null
  ): Promise<SearchSuggestResult> {
    const client = this.requireClient()
    const names = this.getCollectionNames()
    const collections = await this.ready()

    const q = query.trim()
    const sellerFilter = `seller_id:=${escapeTypesenseFilterValue(sellerId)}`
    const branch = collections.branchStock
    const productSearch = (withLocation: boolean): TypesenseMultiSearchItem => ({
      collection: collections.products,
      q: q || "*",
      query_by: "title,brand,aliases,synonym_terms,composition,skus",
      query_by_weights: "10,8,7,7,6,9",
      num_typos: "2,2,1,1,2,0",
      infix: "fallback,fallback,fallback,off,fallback,always",
      filter_by:
        withLocation && locationId
          ? `${sellerFilter} && seller_status:=open && ${branchStockFilter(branch, locationId, false)}`
          : `${sellerFilter} && seller_status:=open`,
      sort_by:
        withLocation && locationId
          ? `$${branch}(availability_rank:desc),_text_match:desc,popularity_score:desc`
          : `has_any_stock:desc,_text_match:desc,popularity_score:desc`,
      include_fields: [
        ...PRODUCT_HIT_FIELDS,
        ...(withLocation && locationId ? [`$${branch}(stock_state)`] : []),
      ].join(","),
      per_page: 5,
      highlight_fields: "title,brand",
      enable_overrides: false,
      enable_analytics: false,
    })
    const entitySearch = (type: "brand" | "category"): TypesenseMultiSearchItem => ({
      collection: names.suggestionEntities,
      q: q || "*",
      query_by: "name",
      infix: "fallback",
      filter_by: `${sellerFilter} && entity_type:=${type}`,
      sort_by: "_text_match:desc,product_count:desc",
      per_page: 3,
      enable_overrides: false,
      enable_analytics: false,
    })

    let withLocation = Boolean(locationId)
    let multi
    try {
      multi = await client.multiSearch([
        productSearch(withLocation),
        entitySearch("brand"),
        entitySearch("category"),
      ])
    } catch (err) {
      if (!(withLocation && err instanceof TypesenseHttpError && err.status < 500)) {
        throw err
      }
      withLocation = false
      multi = await client.multiSearch([
        productSearch(false),
        entitySearch("brand"),
        entitySearch("category"),
      ])
    }
    const [prodRes, brandRes, catRes] = multi.results

    const toEntity = (h: TypesenseSearchHit<Record<string, unknown>>) => {
      const d = h.document as unknown as SearchSuggestionEntityDocument
      return {
        id: d.entity_id,
        name: d.name,
        handle: d.handle,
        product_count: d.product_count ?? 0,
      }
    }

    const popularQueries = await (q
      ? this.listTrendingForPrefix(sellerId, q, 3)
      : this.listTrending(sellerId)
    ).catch(() => [])

    return {
      query: q,
      processing_time_ms: prodRes?.search_time_ms ?? 0,
      products: (prodRes?.hits ?? []).map((h) =>
        toProductHit(
          h as unknown as TypesenseSearchHit<SearchProductDocument>,
          withLocation ? branch : null
        )
      ),
      brands: (brandRes?.hits ?? []).map(toEntity),
      categories: (catRes?.hits ?? []).map(toEntity),
      popular_queries: popularQueries,
      engine: "typesense",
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
        active_branch_stock_collection: null,
        collections: [],
      }
    }

    const names = this.getCollectionNames()
    try {
      const [health, cols, active, metrics] = await Promise.all([
        client.health(),
        client.listCollections().catch((): TypesenseCollectionResponse[] => []),
        this.getActiveCollections(true).catch(() => null),
        client.metrics().catch((): Record<string, unknown> => ({})),
      ])

      const own = cols.filter(
        (c) =>
          isOwnVersionedCollection(names, c.name) || c.name === names.suggestionEntities
      )
      const memBytes = Number(metrics["typesense_memory_active_bytes"] ?? 0)
      return {
        enabled: true,
        healthy: Boolean(health.ok),
        engine: "typesense",
        host: cfg.host,
        active_products_collection: active?.products ?? null,
        active_branch_stock_collection: active?.branchStock ?? null,
        collections: own.map((c) => ({ name: c.name, num_documents: c.num_documents })),
        ...(Number.isFinite(memBytes) && memBytes > 0 ? { memory_used_bytes: memBytes } : {}),
      }
    } catch (err) {
      return {
        enabled: true,
        healthy: false,
        engine: "typesense",
        host: cfg.host,
        active_products_collection: null,
        active_branch_stock_collection: null,
        collections: [],
        error: err instanceof Error ? err.message : "Typesense health check failed",
      }
    }
  }
}
