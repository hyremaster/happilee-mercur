import { useMutation, useQuery } from "@tanstack/react-query"

import { fetchQuery } from "@lib/client"
import { queryClient } from "@lib/query-client"

export type VendorSearchAnalyticsEntry = {
  query: string
  count: number
  /** The count over the period just before (popular searches only). */
  previous_count?: number
}

export type VendorSearchTotals = {
  searches: number
  nohits: number
  /** Null when the period reaches past the days shopper picks are kept. */
  pickers: number | null
}

export type VendorSearchAnalyticsResponse = {
  popular_queries: VendorSearchAnalyticsEntry[]
  nohits_queries: VendorSearchAnalyticsEntry[]
  window_days: number
  summary: { current: VendorSearchTotals; previous: VendorSearchTotals }
}

export type VendorTryProduct = { id: string; title: string; thumbnail: string | null; pinned: boolean }

export type VendorTryRule = {
  id: string
  name: string
  query: string
  match_type: "exact" | "contains"
  pinned_product_ids: string[]
  hidden_product_ids: string[]
}

export type VendorTrySearchResponse = {
  query: string
  engine: "typesense" | "postgres_fallback"
  count: number
  results: VendorTryProduct[]
  hidden: VendorTryProduct[]
  /** The pin/hide rules that apply to this search. */
  rules: VendorTryRule[]
}

export type VendorSearchSynonym = {
  id: string
  seller_id: string
  synonym_key: string
  root: string | null
  terms: string[]
  is_active: boolean
  created_at: string
  updated_at: string
}

export type VendorSearchOverride = {
  id: string
  seller_id: string
  name: string
  query: string
  match_type: "exact" | "contains"
  pinned_product_ids: string[]
  hidden_product_ids: string[]
  is_active: boolean
  created_at: string
  updated_at: string
}

export type UpsertVendorSearchSynonymBody = {
  synonym_key: string
  root?: string | null
  terms: string[]
  is_active?: boolean
}

export type UpsertVendorSearchOverrideBody = {
  name: string
  query: string
  match_type: "exact" | "contains"
  pinned_product_ids: string[]
  hidden_product_ids: string[]
  is_active?: boolean
}

const KEY = ["vendor-search"] as const

export const useVendorSearchAnalytics = (limit = 25, days = 30) =>
  useQuery({
    queryKey: [...KEY, "analytics", limit, days],
    queryFn: async () =>
      (await fetchQuery("/vendor/search/analytics", {
        method: "GET",
        query: { limit, days },
      })) as VendorSearchAnalyticsResponse,
  })

/** The store's results for a search, as shoppers get them now. Not counted in analytics. */
export const useVendorSearchTry = (q: string) =>
  useQuery({
    queryKey: [...KEY, "try", q],
    queryFn: async () =>
      (await fetchQuery("/vendor/search/try", {
        method: "GET",
        query: { q, limit: 20 },
      })) as VendorTrySearchResponse,
    enabled: q.trim().length > 0,
  })

export const useVendorSearchSynonyms = () =>
  useQuery({
    queryKey: [...KEY, "synonyms"],
    queryFn: async () =>
      (await fetchQuery("/vendor/search/synonyms", {
        method: "GET",
      })) as { synonyms: VendorSearchSynonym[]; count: number },
  })

const invalidate = (part: string) => () =>
  void queryClient.invalidateQueries({ queryKey: [...KEY, part] })

export const useUpsertVendorSearchSynonym = () =>
  useMutation({
    mutationFn: async (body: UpsertVendorSearchSynonymBody) =>
      (await fetchQuery("/vendor/search/synonyms", {
        method: "POST",
        body,
      })) as { synonym: VendorSearchSynonym; reindex_queued: boolean },
    onSuccess: invalidate("synonyms"),
  })

export const useDeleteVendorSearchSynonym = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/search/synonyms/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })) as { id: string; deleted: boolean; reindex_queued: boolean },
    onSuccess: invalidate("synonyms"),
  })

export const useSeedPharmacySynonyms = () =>
  useMutation({
    mutationFn: async () =>
      (await fetchQuery("/vendor/search/synonyms/seed-pharmacy", {
        method: "POST",
      })) as { seeded: number; reindex_queued: boolean },
    onSuccess: invalidate("synonyms"),
  })

export const useVendorSearchOverrides = () =>
  useQuery({
    queryKey: [...KEY, "overrides"],
    queryFn: async () =>
      (await fetchQuery("/vendor/search/overrides", {
        method: "GET",
      })) as { overrides: VendorSearchOverride[]; count: number },
  })

export const useUpsertVendorSearchOverride = () =>
  useMutation({
    mutationFn: async (body: UpsertVendorSearchOverrideBody) =>
      (await fetchQuery("/vendor/search/overrides", {
        method: "POST",
        body,
      })) as { override: VendorSearchOverride },
    onSuccess: () => {
      invalidate("overrides")()
      invalidate("try")()
    },
  })

export const useDeleteVendorSearchOverride = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/search/overrides/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })) as { id: string; deleted: boolean },
    onSuccess: () => {
      invalidate("overrides")()
      invalidate("try")()
    },
  })

/** Queues a background rebuild (202). Limited to once per 5 minutes per store. */
export const useReindexVendorSearch = () =>
  useMutation({
    mutationFn: async () =>
      (await fetchQuery("/vendor/search/reindex", {
        method: "POST",
      })) as { queued: boolean },
  })

export type VendorTrendingMode = "pinned" | "hidden"

export type VendorTrendingTerm = {
  id: string
  seller_id: string
  label: string
  term_key: string
  mode: VendorTrendingMode
  rank: number
  created_at: string
}

export type VendorTrendingExclusion = "hidden" | "sensitive" | "too_few_shoppers" | "too_few_days"

export type VendorTrendingCandidate = {
  term_key: string
  label: string
  shoppers: number
  days: number
  score: number
  excluded: VendorTrendingExclusion | null
}

export type VendorTrendingOverview = {
  trending: string[]
  pinned: VendorTrendingTerm[]
  hidden: VendorTrendingTerm[]
  candidates: VendorTrendingCandidate[]
  window_days: number
  min_shoppers: number
  min_days: number
}

export const useVendorSearchTrending = () =>
  useQuery({
    queryKey: [...KEY, "trending"],
    queryFn: async () =>
      (await fetchQuery("/vendor/search/trending", {
        method: "GET",
      })) as VendorTrendingOverview,
  })

/** Pin or hide a term; saving an existing term switches its mode. */
export const useUpsertVendorTrendingTerm = () =>
  useMutation({
    mutationFn: async (body: { label: string; mode: VendorTrendingMode }) =>
      (await fetchQuery("/vendor/search/trending/terms", {
        method: "POST",
        body,
      })) as { term: VendorTrendingTerm },
    onSuccess: invalidate("trending"),
  })

export const useUpdateVendorTrendingTerm = () =>
  useMutation({
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string
      label?: string
      mode?: VendorTrendingMode
      rank?: number
    }) =>
      (await fetchQuery(`/vendor/search/trending/terms/${encodeURIComponent(id)}`, {
        method: "POST",
        body,
      })) as { term: VendorTrendingTerm },
    onSuccess: invalidate("trending"),
  })

export const useDeleteVendorTrendingTerm = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/search/trending/terms/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })) as { id: string; deleted: boolean },
    onSuccess: invalidate("trending"),
  })

/** Comma-separated text to a trimmed, de-duplicated list. */
export const splitList = (value: string): string[] => [
  ...new Set(
    value
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean)
  ),
]
