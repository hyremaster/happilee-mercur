import { useMutation, useQuery } from "@tanstack/react-query"

import { fetchQuery } from "@lib/client"
import { queryClient } from "@lib/query-client"

export type VendorSearchAnalyticsEntry = {
  query: string
  count: number
}

export type VendorSearchAnalyticsResponse = {
  popular_queries: VendorSearchAnalyticsEntry[]
  nohits_queries: VendorSearchAnalyticsEntry[]
  window_days: number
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
    onSuccess: invalidate("overrides"),
  })

export const useDeleteVendorSearchOverride = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/search/overrides/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })) as { id: string; deleted: boolean },
    onSuccess: invalidate("overrides"),
  })

/** Queues a background rebuild (202). Limited to once per 5 minutes per store. */
export const useReindexVendorSearch = () =>
  useMutation({
    mutationFn: async () =>
      (await fetchQuery("/vendor/search/reindex", {
        method: "POST",
      })) as { queued: boolean },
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
