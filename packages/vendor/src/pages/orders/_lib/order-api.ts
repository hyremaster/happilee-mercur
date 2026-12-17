import { useMutation, useQuery } from "@tanstack/react-query";

import { ordersQueryKeys } from "@hooks/api/orders";
import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

import type { StatusConfig, StockMode } from "./order-logic";

export type StatusCounts = {
  counts: Record<string, number>;
  oldest_placed_at: string | null;
  statuses: StatusConfig[];
  stock_mode: StockMode;
};

/** Orders per status, the store's statuses and stock mode. Refreshes every 30 s. */
export const useOrderStatusCounts = () =>
  useQuery({
    queryKey: [...ordersQueryKeys.all, "status-counts"],
    queryFn: async () => {
      const since = new Date();
      since.setHours(0, 0, 0, 0);
      return (await fetchQuery("/vendor/order-status-counts", {
        method: "GET",
        query: { since: since.toISOString() },
      })) as StatusCounts;
    },
    refetchInterval: 30_000,
  });

export type BranchOption = {
  id: string;
  name: string;
  current: boolean;
  skipped: "paused" | "online_off" | "inactive" | null;
  distance_km: number | null;
  covers_address: boolean | null;
  lines: Array<{ line_item_id: string; title: string; needed: number; available: number }>;
  all_in_stock: boolean;
  slot: { start_time: string | null; remaining: number | null; has_room: boolean } | null;
};

export type BranchOptions = {
  current_location_id: string | null;
  fulfillment_type: "delivery" | "pickup" | null;
  has_fulfillment: boolean;
  options: BranchOption[];
};

export const useBranchOptions = (orderId: string) =>
  useQuery({
    queryKey: [...ordersQueryKeys.detail(orderId), "branch-options"],
    queryFn: async () =>
      (await fetchQuery(`/vendor/orders/${orderId}/branch-options`, { method: "GET" })) as BranchOptions,
  });

export const useMoveOrderBranch = (orderId: string) =>
  useMutation({
    mutationFn: (body: { location_id: string; reason?: string; allow_short?: boolean }) =>
      fetchQuery(`/vendor/orders/${orderId}/move-branch`, { method: "POST", body }) as Promise<{
        location_id: string;
        location_name: string;
      }>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ordersQueryKeys.all }),
  });

/** Moving status also refreshes the list counts. */
export const refreshOrders = () => queryClient.invalidateQueries({ queryKey: ordersQueryKeys.all });
