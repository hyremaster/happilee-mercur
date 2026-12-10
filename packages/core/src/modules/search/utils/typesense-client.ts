/**
 * Lightweight, strictly-typed Typesense HTTP client (Typesense v28+; tested
 * against v29 semantics). Uses only per-request search parameters for
 * curation, so nothing one store configures is stored collection-wide.
 * Zero external dependencies — uses native `fetch` with explicit AbortSignal timeouts
 * so search failures degrade gracefully without hanging storefront requests.
 */

export interface TypesenseClientConfig {
  host: string
  apiKey: string
  searchTimeoutMs?: number
  writeTimeoutMs?: number
}

export interface TypesenseFieldSchema {
  name: string
  type: string
  facet?: boolean
  optional?: boolean
  index?: boolean
  sort?: boolean
  infix?: boolean
  reference?: string
}

export interface TypesenseCollectionSchema {
  name: string
  fields: TypesenseFieldSchema[]
  default_sorting_field?: string
  token_separators?: string[]
  enable_nested_fields?: boolean
}

export interface TypesenseCollectionResponse {
  name: string
  num_documents: number
  fields: TypesenseFieldSchema[]
}

export interface TypesenseAliasResponse {
  name: string
  collection_name: string
}

export interface TypesenseSearchParams {
  q: string
  query_by: string
  query_by_weights?: string
  num_typos?: string
  infix?: string
  filter_by?: string
  sort_by?: string
  facet_by?: string
  facet_query?: string
  max_facet_values?: number
  page?: number
  per_page?: number
  drop_tokens_threshold?: number
  typo_tokens_threshold?: number
  include_fields?: string
  exclude_fields?: string
  highlight_fields?: string
  highlight_full_fields?: string
  /** `id:position` pairs, comma separated (per-request curation). */
  pinned_hits?: string
  /** Comma-separated ids removed from this request's results. */
  hidden_hits?: string
  /** Apply `filter_by` to pinned/hidden hits too (keeps curation in-tenant). */
  filter_curated_hits?: boolean
  /** Ignore any collection-level overrides (none are created by this build). */
  enable_overrides?: boolean
  enable_analytics?: boolean
  prefix?: string
  facet_return_parent?: string
}

export interface TypesenseHighlight {
  field: string
  snippet?: string
  value?: string
  snippets?: string[]
  values?: string[]
  /** Document tokens that matched: `string[]`, or `string[][]` for array fields. */
  matched_tokens?: unknown
}

export interface TypesenseSearchHit<TDoc> {
  document: TDoc & Record<string, unknown>
  highlights?: TypesenseHighlight[]
  text_match?: number
}

export interface TypesenseFacetCountEntry {
  value: string
  count: number
  highlighted?: string
}

export interface TypesenseFacetCount {
  field_name: string
  counts: TypesenseFacetCountEntry[]
}

export interface TypesenseSearchResponse<TDoc> {
  found: number
  out_of?: number
  page: number
  search_time_ms: number
  hits?: TypesenseSearchHit<TDoc>[]
  facet_counts?: TypesenseFacetCount[]
  error?: string
  code?: number
}

export interface TypesenseMultiSearchItem extends TypesenseSearchParams {
  collection: string
}

export interface TypesenseMultiSearchResponse {
  results: TypesenseSearchResponse<Record<string, unknown>>[]
}

export interface TypesenseImportResult {
  imported: number
  failed: number
  errors: string[]
}

/** Documents per HTTP import request; bounds request size and memory. */
const IMPORT_CHUNK_SIZE = 500

export interface TypesenseLegacyRule {
  id: string
}

export class TypesenseHttpError extends Error {
  readonly status: number
  readonly body: string

  constructor(status: number, body: string, path: string) {
    super(`Typesense ${status} on ${path}: ${body.slice(0, 240)}`)
    this.name = "TypesenseHttpError"
    this.status = status
    this.body = body
  }
}

/**
 * Safely quote a single string value for Typesense `filter_by` expressions.
 * Strips backticks and control characters to prevent filter injection.
 */
export function escapeTypesenseFilterValue(value: string): string {
  // Backticks end the quoted value; control characters have no place in a filter.
  const sanitized = value.replace(/[`\p{Cc}]/gu, "").trim()
  return `\`${sanitized}\``
}

/** Format a list of values for Typesense `field:=[a,b]` filters. */
export function formatTypesenseFilterList(values: string[]): string {
  return `[${values.map(escapeTypesenseFilterValue).join(",")}]`
}

export class TypesenseClient {
  private readonly baseUrl_: string
  private readonly apiKey_: string
  private readonly searchTimeoutMs_: number
  private readonly writeTimeoutMs_: number

  constructor(config: TypesenseClientConfig) {
    this.baseUrl_ = config.host.replace(/\/+$/, "")
    this.apiKey_ = config.apiKey
    this.searchTimeoutMs_ = config.searchTimeoutMs ?? 1500
    this.writeTimeoutMs_ = config.writeTimeoutMs ?? 15000
  }

  getHost(): string {
    return this.baseUrl_
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    options: {
      query?: Record<string, string | number | boolean | undefined>
      body?: unknown
      rawBody?: string
      contentType?: string
      timeoutMs?: number
    } = {}
  ): Promise<T> {
    const url = new URL(`${this.baseUrl_}${path}`)
    if (options.query) {
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined && v !== "") {
          url.searchParams.set(k, String(v))
        }
      }
    }

    const headers: Record<string, string> = {
      "X-TYPESENSE-API-KEY": this.apiKey_,
    }
    let bodyPayload: string | undefined
    if (options.rawBody !== undefined) {
      bodyPayload = options.rawBody
      headers["Content-Type"] = options.contentType ?? "text/plain"
    } else if (options.body !== undefined) {
      bodyPayload = JSON.stringify(options.body)
      headers["Content-Type"] = options.contentType ?? "application/json"
    }

    const timeout =
      options.timeoutMs ??
      (method === "GET" ? this.searchTimeoutMs_ : this.writeTimeoutMs_)

    const response = await fetch(url.toString(), {
      method,
      headers,
      body: bodyPayload,
      signal: AbortSignal.timeout(timeout),
    })

    const text = await response.text()
    if (!response.ok) {
      throw new TypesenseHttpError(response.status, text, path)
    }

    if (!text) {
      return {} as T
    }
    try {
      return JSON.parse(text) as T
    } catch {
      return text as unknown as T
    }
  }

  async health(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>("GET", "/health", {
      timeoutMs: this.searchTimeoutMs_,
    })
  }

  async metrics(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>("GET", "/metrics.json", {
      timeoutMs: this.searchTimeoutMs_,
    })
  }

  async listCollections(): Promise<TypesenseCollectionResponse[]> {
    return this.request<TypesenseCollectionResponse[]>("GET", "/collections", {
      timeoutMs: this.writeTimeoutMs_,
    })
  }

  async getCollection(
    name: string,
    timeoutMs?: number
  ): Promise<TypesenseCollectionResponse | null> {
    try {
      return await this.request<TypesenseCollectionResponse>(
        "GET",
        `/collections/${encodeURIComponent(name)}`,
        { timeoutMs: timeoutMs ?? this.writeTimeoutMs_ }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return null
      }
      throw err
    }
  }

  async createCollection(
    schema: TypesenseCollectionSchema
  ): Promise<TypesenseCollectionResponse> {
    return this.request<TypesenseCollectionResponse>("POST", "/collections", {
      body: schema,
      timeoutMs: this.writeTimeoutMs_,
    })
  }

  async deleteCollection(name: string): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        `/collections/${encodeURIComponent(name)}`,
        { timeoutMs: this.writeTimeoutMs_ }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return
      }
      throw err
    }
  }

  async getAlias(
    aliasName: string,
    timeoutMs?: number
  ): Promise<TypesenseAliasResponse | null> {
    try {
      return await this.request<TypesenseAliasResponse>(
        "GET",
        `/aliases/${encodeURIComponent(aliasName)}`,
        { timeoutMs: timeoutMs ?? this.writeTimeoutMs_ }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return null
      }
      throw err
    }
  }

  async upsertAlias(
    aliasName: string,
    collectionName: string
  ): Promise<TypesenseAliasResponse> {
    return this.request<TypesenseAliasResponse>(
      "PUT",
      `/aliases/${encodeURIComponent(aliasName)}`,
      {
        body: { collection_name: collectionName },
        timeoutMs: this.writeTimeoutMs_,
      }
    )
  }

  async importDocuments<TDoc extends object>(
    collectionName: string,
    documents: TDoc[],
    action: "upsert" | "emplace" | "create" | "update" = "upsert"
  ): Promise<TypesenseImportResult> {
    const total: TypesenseImportResult = { imported: 0, failed: 0, errors: [] }
    for (let i = 0; i < documents.length; i += IMPORT_CHUNK_SIZE) {
      const chunk = documents.slice(i, i + IMPORT_CHUNK_SIZE)
      const res = await this.importChunk(collectionName, chunk, action)
      total.imported += res.imported
      total.failed += res.failed
      for (const e of res.errors) {
        if (total.errors.length < 10) {
          total.errors.push(e)
        }
      }
    }
    return total
  }

  private async importChunk<TDoc extends object>(
    collectionName: string,
    documents: TDoc[],
    action: "upsert" | "emplace" | "create" | "update"
  ): Promise<TypesenseImportResult> {
    if (!documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const ndjson = documents.map((d) => JSON.stringify(d)).join("\n")
    const raw = await this.request<string>(
      "POST",
      `/collections/${encodeURIComponent(collectionName)}/documents/import`,
      {
        query: { action, batch_size: 100 },
        rawBody: ndjson,
        contentType: "text/plain",
        timeoutMs: Math.max(this.writeTimeoutMs_, 30000),
      }
    )

    const lines =
      typeof raw === "string"
        ? raw.split("\n").filter((l) => l.trim().length > 0)
        : [JSON.stringify(raw)]

    let imported = 0
    let failed = 0
    const errors: string[] = []
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line) as { success?: boolean; error?: string }
        if (parsed.success) {
          imported++
        } else {
          failed++
          if (parsed.error && errors.length < 10) {
            errors.push(parsed.error)
          }
        }
      } catch {
        failed++
      }
    }
    // A response with fewer lines than documents means the rest were not written.
    if (lines.length < documents.length) {
      failed += documents.length - lines.length
    }
    return { imported, failed, errors }
  }

  async deleteDocument(collectionName: string, id: string): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        `/collections/${encodeURIComponent(collectionName)}/documents/${encodeURIComponent(id)}`,
        { timeoutMs: this.writeTimeoutMs_ }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return
      }
      throw err
    }
  }

  async deleteByFilter(
    collectionName: string,
    filterBy: string
  ): Promise<{ num_deleted: number }> {
    try {
      return await this.request<{ num_deleted: number }>(
        "DELETE",
        `/collections/${encodeURIComponent(collectionName)}/documents`,
        {
          query: { filter_by: filterBy },
          timeoutMs: this.writeTimeoutMs_,
        }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return { num_deleted: 0 }
      }
      throw err
    }
  }

  async search<TDoc>(
    collectionName: string,
    params: TypesenseSearchParams
  ): Promise<TypesenseSearchResponse<TDoc>> {
    return this.request<TypesenseSearchResponse<TDoc>>(
      "GET",
      `/collections/${encodeURIComponent(collectionName)}/documents/search`,
      {
        query: params as unknown as Record<string, string | number | boolean | undefined>,
        timeoutMs: this.searchTimeoutMs_,
      }
    )
  }

  /**
   * POST /multi_search. Unlike GET search it has no 4000-character query
   * string limit. Typesense answers 200 even when one search fails, so a
   * per-search error is rethrown as a TypesenseHttpError.
   */
  async multiSearch(
    searches: TypesenseMultiSearchItem[]
  ): Promise<TypesenseMultiSearchResponse> {
    const res = await this.request<TypesenseMultiSearchResponse>("POST", "/multi_search", {
      body: { searches },
      timeoutMs: this.searchTimeoutMs_,
    })
    const results = Array.isArray(res.results) ? res.results : []
    results.forEach((r, idx) => {
      if (r && (r.error || (typeof r.code === "number" && r.code >= 400))) {
        throw new TypesenseHttpError(
          typeof r.code === "number" ? r.code : 400,
          String(r.error ?? "search failed"),
          `/multi_search[${idx}]`
        )
      }
    })
    return { results }
  }

  /** Add fields to an existing collection (Typesense schema update). */
  async addCollectionFields(
    collectionName: string,
    fields: TypesenseFieldSchema[]
  ): Promise<void> {
    if (!fields.length) {
      return
    }
    await this.request<unknown>(
      "PATCH",
      `/collections/${encodeURIComponent(collectionName)}`,
      { body: { fields }, timeoutMs: Math.max(this.writeTimeoutMs_, 60000) }
    )
  }

  /** Collection-level synonyms (used only to remove ones earlier builds wrote). */
  async listSynonyms(collectionName: string): Promise<TypesenseLegacyRule[]> {
    try {
      const res = await this.request<{ synonyms?: TypesenseLegacyRule[] }>(
        "GET",
        `/collections/${encodeURIComponent(collectionName)}/synonyms`,
        { timeoutMs: this.writeTimeoutMs_ }
      )
      return Array.isArray(res.synonyms) ? res.synonyms : []
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return []
      }
      throw err
    }
  }

  async deleteSynonym(collectionName: string, id: string): Promise<void> {
    await this.deleteIgnoringMissing(
      `/collections/${encodeURIComponent(collectionName)}/synonyms/${encodeURIComponent(id)}`
    )
  }

  /** Collection-level overrides (used only to remove ones earlier builds wrote). */
  async listOverrides(collectionName: string): Promise<TypesenseLegacyRule[]> {
    try {
      const res = await this.request<{ overrides?: TypesenseLegacyRule[] }>(
        "GET",
        `/collections/${encodeURIComponent(collectionName)}/overrides`,
        { timeoutMs: this.writeTimeoutMs_ }
      )
      return Array.isArray(res.overrides) ? res.overrides : []
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return []
      }
      throw err
    }
  }

  async deleteOverride(collectionName: string, id: string): Promise<void> {
    await this.deleteIgnoringMissing(
      `/collections/${encodeURIComponent(collectionName)}/overrides/${encodeURIComponent(id)}`
    )
  }

  async deleteAnalyticsRule(name: string): Promise<void> {
    await this.deleteIgnoringMissing(`/analytics/rules/${encodeURIComponent(name)}`)
  }

  private async deleteIgnoringMissing(path: string): Promise<void> {
    try {
      await this.request<unknown>("DELETE", path, { timeoutMs: this.writeTimeoutMs_ })
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return
      }
      throw err
    }
  }
}
