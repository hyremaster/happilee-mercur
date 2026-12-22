import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  InventoryOverviewView,
  VendorInventoryOverviewDetailResponse,
  VendorInventoryOverviewResponse,
} from "@mercurjs/types";

import { inventoryItemsQueryKeys } from "@hooks/api/inventory";
import { productsQueryKeys } from "@hooks/api/products";
import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

export type InventoryOverviewParams = {
  view: InventoryOverviewView;
  q: string;
  location_id: string;
  limit: number;
  offset: number;
};

// Under the inventory item keys, so the edit drawers refresh these too.
const detailKey = (id: string) => [...inventoryItemsQueryKeys.detail(id), "overview"] as const;

const clean = (p: InventoryOverviewParams): Record<string, string | number> =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v !== "" && v !== "all")) as Record<string, string | number>;

/** One page of stock, with the number of items in each tab. */
export const useInventoryOverview = (params: InventoryOverviewParams) =>
  useQuery({
    queryKey: [...inventoryItemsQueryKeys.lists(), "overview", params],
    queryFn: async () =>
      (await fetchQuery("/vendor/inventory-overview", { method: "GET", query: clean(params) })) as VendorInventoryOverviewResponse,
    placeholderData: (prev) => prev,
  });

export const useInventoryOverviewDetail = (id: string) =>
  useQuery({
    queryKey: detailKey(id),
    queryFn: async () =>
      ((await fetchQuery(`/vendor/inventory-overview/${id}`, { method: "GET" })) as VendorInventoryOverviewDetailResponse).item,
  });

const refreshStock = async (id: string) => {
  void queryClient.invalidateQueries({ queryKey: inventoryItemsQueryKeys.lists() });
  void queryClient.invalidateQueries({ queryKey: productsQueryKeys.all });
  await queryClient.invalidateQueries({ queryKey: inventoryItemsQueryKeys.detail(id) });
};

/** Put an item on or off sale at one branch. */
export const useBranchSwitch = (id: string) =>
  useMutation({
    mutationFn: (input: { product_id: string; variant_ids: string[]; location_id: string; is_available: boolean }) =>
      fetchQuery(`/vendor/products/${input.product_id}/availability`, {
        method: "POST",
        body: { is_available: input.is_available, variant_ids: input.variant_ids, location_ids: [input.location_id] },
      }),
    onSuccess: () => refreshStock(id),
  });

export const useShelfCount = (id: string) =>
  useMutation({
    mutationFn: (input: { location_id: string; stocked_quantity: number }) =>
      fetchQuery(`/vendor/inventory-items/${id}/location-levels/${input.location_id}`, {
        method: "POST",
        body: { stocked_quantity: input.stocked_quantity },
      }),
    onSuccess: () => refreshStock(id),
  });
