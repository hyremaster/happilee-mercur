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
  filter_by: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type VendorSearchReindexResult = {
  indexed_products: number
  indexed_stock_rows: number
  indexed_entities: number
  swapped_collection: string | null
  skipped_reason?: string
}

const KEY = ["vendor-search"]

export const useVendorSearchAnalytics = (limit = 25) =>
  useQuery({
    queryKey: [...KEY, "analytics", limit],
    queryFn: async () =>
      (await fetchQuery("/vendor/search/analytics", {
        method: "GET",
        query: { limit },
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

export const useUpsertVendorSearchSynonym = () =>
  useMutation({
    mutationFn: async (body: {
      synonym_key: string
      root?: string | null
      terms: string[]
      is_active?: boolean
    }) =>
      (await fetchQuery("/vendor/search/synonyms", {
        method: "POST",
        body,
      })) as { synonym: VendorSearchSynonym },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...KEY, "synonyms"] })
    },
  })

export const useDeleteVendorSearchSynonym = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/search/synonyms/${id}`, {
        method: "DELETE",
      })) as { id: string; deleted: boolean },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...KEY, "synonyms"] })
    },
  })

export const useSeedPharmacySynonyms = () =>
  useMutation({
    mutationFn: async () =>
      (await fetchQuery("/vendor/search/synonyms/seed-pharmacy", {
        method: "POST",
      })) as { seeded: number },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...KEY, "synonyms"] })
    },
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
    mutationFn: async (body: {
      name: string
      query: string
      match_type: "exact" | "contains"
      pinned_product_ids: string[]
      hidden_product_ids: string[]
      filter_by?: string | null
      is_active?: boolean
    }) =>
      (await fetchQuery("/vendor/search/overrides", {
        method: "POST",
        body,
      })) as { override: VendorSearchOverride },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...KEY, "overrides"] })
    },
  })

export const useDeleteVendorSearchOverride = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/search/overrides/${id}`, {
        method: "DELETE",
      })) as { id: string; deleted: boolean },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...KEY, "overrides"] })
    },
  })

export const useReindexVendorSearch = () =>
  useMutation({
    mutationFn: async () =>
      (await fetchQuery("/vendor/search/reindex", {
        method: "POST",
      })) as VendorSearchReindexResult,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })
