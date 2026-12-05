import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

import type { RefillItemImportRow } from "./chronic-sheet";

export type RefillItem = {
  id: string;
  item_external_id: string;
  item_name: string;
  group_key: string | null;
  default_cycle_days: number | null;
  is_active: boolean;
  allow_sensitive: boolean;
  flag: "narcotic_psychiatric" | "scheduled" | null;
  source: "import" | "manual";
  note: string | null;
};

export type RefillItemsQuery = { q?: string; flagged?: "true"; offset: number; limit: number };

export type RefillItemImportResult = {
  imported: number;
  updated: number;
  deactivated: number;
  flagged: number;
  unknown_items: string[];
};

const ITEMS_KEY = ["refill-items"];

export const useRefillItems = (query: RefillItemsQuery) =>
  useQuery({
    queryKey: [...ITEMS_KEY, query],
    queryFn: async () =>
      (await fetchQuery("/vendor/refill-reminders/items", { method: "GET", query })) as {
        refill_items: RefillItem[];
        count: number;
      },
    placeholderData: keepPreviousData,
  });

const refresh = () => queryClient.invalidateQueries({ queryKey: ITEMS_KEY });

export const useImportRefillItems = () =>
  useMutation({
    mutationFn: async (body: { provider_id: string; mode: "merge" | "replace"; rows: RefillItemImportRow[] }) =>
      (await fetchQuery("/vendor/refill-reminders/items/import", { method: "POST", body })) as RefillItemImportResult,
    onSuccess: refresh,
  });

export const useUpdateRefillItem = () =>
  useMutation({
    mutationFn: async ({ id, ...body }: { id: string; is_active?: boolean; allow_sensitive?: boolean }) =>
      fetchQuery(`/vendor/refill-reminders/items/${id}`, { method: "POST", body }),
    onSuccess: refresh,
  });

export const useDeleteRefillItem = () =>
  useMutation({
    mutationFn: async (id: string) => fetchQuery(`/vendor/refill-reminders/items/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
