/**
 * Lightweight, strictly-typed Typesense HTTP client (supports Typesense v27–v29+).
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
  synonym_sets?: string
  curation_sets?: string
  analytics_tag?: string
  enable_analytics?: boolean
  prefix?: string
}

export interface TypesenseHighlight {
  field: string
  snippet?: string
  value?: string
  snippets?: string[]
  values?: string[]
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

export interface TypesenseMultiSearchItem {
  collection: string
  q: string
  query_by: string
  query_by_weights?: string
  num_typos?: string
  infix?: string
  filter_by?: string
  sort_by?: string
  per_page?: number
  include_fields?: string
  highlight_fields?: string
  synonym_sets?: string
  curation_sets?: string
  enable_analytics?: boolean
  analytics_tag?: string
}

export interface TypesenseMultiSearchResponse {
  results: TypesenseSearchResponse<Record<string, unknown>>[]
}

export interface TypesenseImportResult {
  imported: number
  failed: number
  errors: string[]
}

export interface TypesenseSynonymSetItem {
  id: string
  root?: string
  synonyms: string[]
}

export interface TypesenseCurationItem {
  id: string
  rule: {
    query: string
    match: "exact" | "contains"
  }
  includes?: { id: string; position: number }[]
  excludes?: { id: string }[]
  filter_by?: string
  remove_matched_tokens?: boolean
}

export interface TypesenseAnalyticsRule {
  name: string
  type: "popular_queries" | "nohits_queries" | "counter" | "log"
  collection?: string
  event_type?: string
  params: Record<string, unknown>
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
  const sanitized = value.replace(/[`\r\n\0]/g, "").trim()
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

  async getCollection(name: string): Promise<TypesenseCollectionResponse | null> {
    try {
      return await this.request<TypesenseCollectionResponse>(
        "GET",
        `/collections/${encodeURIComponent(name)}`,
        { timeoutMs: this.writeTimeoutMs_ }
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

  async getAlias(aliasName: string): Promise<TypesenseAliasResponse | null> {
    try {
      return await this.request<TypesenseAliasResponse>(
        "GET",
        `/aliases/${encodeURIComponent(aliasName)}`,
        { timeoutMs: this.writeTimeoutMs_ }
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
    if (!documents.length) {
      return { imported: 0, failed: 0, errors: [] }
    }
    const ndjson = documents.map((d) => JSON.stringify(d)).join("\n")
    const raw = await this.request<string>(
      "POST",
      `/collections/${encodeURIComponent(collectionName)}/documents/import`,
      {
        query: { action, batch_size: 200 },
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

  async multiSearch(
    searches: TypesenseMultiSearchItem[]
  ): Promise<TypesenseMultiSearchResponse> {
    return this.request<TypesenseMultiSearchResponse>("POST", "/multi_search", {
      body: { searches },
      timeoutMs: this.searchTimeoutMs_,
    })
  }

  /**
   * Upsert a per-seller synonym set (Typesense v29+ `/synonym_sets/{name}`),
   * falling back to legacy collection synonyms on v27/v28.
   */
  async upsertSynonymSet(
    setName: string,
    collectionName: string,
    items: TypesenseSynonymSetItem[]
  ): Promise<void> {
    try {
      await this.request<unknown>(
        "PUT",
        `/synonym_sets/${encodeURIComponent(setName)}`,
        {
          body: { items },
          timeoutMs: this.writeTimeoutMs_,
        }
      )
      return
    } catch (err) {
      if (!(err instanceof TypesenseHttpError && err.status === 404)) {
        throw err
      }
    }

    // Legacy v27/v28 fallback: per-collection synonyms.
    for (const item of items) {
      await this.request<unknown>(
        "PUT",
        `/collections/${encodeURIComponent(collectionName)}/synonyms/${encodeURIComponent(item.id)}`,
        {
          body: item.root
            ? { root: item.root, synonyms: item.synonyms }
            : { synonyms: item.synonyms },
          timeoutMs: this.writeTimeoutMs_,
        }
      )
    }
  }

  async deleteLegacySynonym(
    collectionName: string,
    synonymId: string
  ): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        `/collections/${encodeURIComponent(collectionName)}/synonyms/${encodeURIComponent(synonymId)}`,
        { timeoutMs: this.writeTimeoutMs_ }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return
      }
      throw err
    }
  }

  /**
   * Upsert a per-seller curation set (Typesense v29+ `/curation_sets/{name}`),
   * falling back to legacy `/collections/{name}/overrides/{id}` on v27/v28.
   */
  async upsertCurationSet(
    setName: string,
    collectionName: string,
    items: TypesenseCurationItem[]
  ): Promise<void> {
    try {
      await this.request<unknown>(
        "PUT",
        `/curation_sets/${encodeURIComponent(setName)}`,
        {
          body: { items },
          timeoutMs: this.writeTimeoutMs_,
        }
      )
      return
    } catch (err) {
      if (!(err instanceof TypesenseHttpError && err.status === 404)) {
        throw err
      }
    }

    for (const item of items) {
      await this.request<unknown>(
        "PUT",
        `/collections/${encodeURIComponent(collectionName)}/overrides/${encodeURIComponent(item.id)}`,
        {
          body: {
            rule: item.rule,
            includes: item.includes,
            excludes: item.excludes,
            filter_by: item.filter_by,
          },
          timeoutMs: this.writeTimeoutMs_,
        }
      )
    }
  }

  async deleteLegacyOverride(
    collectionName: string,
    overrideId: string
  ): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        `/collections/${encodeURIComponent(collectionName)}/overrides/${encodeURIComponent(overrideId)}`,
        { timeoutMs: this.writeTimeoutMs_ }
      )
    } catch (err) {
      if (err instanceof TypesenseHttpError && err.status === 404) {
        return
      }
      throw err
    }
  }

  async upsertAnalyticsRule(rule: TypesenseAnalyticsRule): Promise<void> {
    try {
      await this.request<unknown>(
        "PUT",
        `/analytics/rules/${encodeURIComponent(rule.name)}`,
        {
          body: rule,
          timeoutMs: this.writeTimeoutMs_,
        }
      )
    } catch (err) {
      // Analytics rules are best-effort across Typesense v27–v29 payload variations.
      if (
        err instanceof TypesenseHttpError &&
        (err.status === 400 || err.status === 404 || err.status === 409)
      ) {
        try {
          await this.request<unknown>("POST", "/analytics/rules", {
            body: rule,
            timeoutMs: this.writeTimeoutMs_,
          })
          return
        } catch {
          return
        }
      }
      throw err
    }
  }
}
