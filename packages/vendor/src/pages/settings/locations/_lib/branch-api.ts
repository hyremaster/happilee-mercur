import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { StoreFeatureKey } from "@mercurjs/types";

import { useMe } from "@hooks/api/members";
import { stockLocationsQueryKeys } from "@hooks/api/stock-locations";
import { useStoreFeatures } from "@hooks/api/store-features";
import { fetchQuery } from "@lib/client";
import {
  createStoreLocation,
  deleteStoreLocation,
  getStoreLocations,
  updateStoreLocation,
  type CreateStoreLocationPayload,
  type UpdateStoreLocationPayload,
} from "@/services/storeServices";

import type {
  Branch,
  BranchSlots,
  ChargeRule,
  CoveragePincode,
  SlotTemplate,
} from "./branch-logic";

export const branchKeys = {
  list: (sellerId: string) => ["store-onboarding-locations", sellerId] as const,
  coverage: (sellerId: string) => ["branch-coverage", sellerId] as const,
  slots: (locationId: string) => ["vendor-location-delivery-slots", locationId] as const,
  chargeRule: ["vendor-delivery-charge-rules"] as const,
  requests: (sellerId: string, days: number) => ["store-delivery-requests", sellerId, days] as const,
};

export const useSellerId = () => {
  const { seller_member } = useMe();
  return seller_member?.seller?.id;
};

/** Which delivery features this store has switched on. */
export const useDeliveryFeatures = () => {
  const { isEnabled } = useStoreFeatures();
  return {
    slots: isEnabled(StoreFeatureKey.DELIVERY_SLOTS),
    fees: isEnabled(StoreFeatureKey.DELIVERY_CHARGE_RULES),
  };
};

export const useBranches = () => {
  const sellerId = useSellerId();
  const query = useQuery({
    queryKey: branchKeys.list(sellerId ?? ""),
    enabled: !!sellerId,
    queryFn: async () => (await getStoreLocations(sellerId!)).locations as unknown as Branch[],
  });
  return { sellerId, ...query };
};

const getSlots = async (locationId: string) =>
  (await fetchQuery(`/vendor/delivery-slots/locations/${locationId}`, { method: "GET" })) as BranchSlots;

export const useBranchSlots = (locationId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: branchKeys.slots(locationId ?? ""),
    enabled: !!locationId && enabled,
    queryFn: () => getSlots(locationId!),
  });

/** Slot data for several branches, keyed by branch id. */
export const useAllBranchSlots = (ids: string[], enabled: boolean) => {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: branchKeys.slots(id),
      enabled,
      queryFn: () => getSlots(id),
    })),
  });
  const byId = new Map<string, BranchSlots | undefined>();
  ids.forEach((id, i) => byId.set(id, results[i]?.data));
  return byId;
};

export type BranchSkipReason = "paused" | "online_off" | "inactive";
export type Coverage = {
  branches: Array<{ id: string; name: string; latitude: number | null; longitude: number | null; skipped: BranchSkipReason | null }>;
  pincodes: CoveragePincode[];
};

export const useCoverage = () => {
  const sellerId = useSellerId();
  return useQuery({
    queryKey: branchKeys.coverage(sellerId ?? ""),
    enabled: !!sellerId,
    queryFn: async () =>
      (await fetchQuery(`/vendor/store-onboarding/${sellerId}/coverage`, { method: "GET" })) as Coverage,
  });
};

export const useChargeRule = (enabled: boolean) =>
  useQuery({
    queryKey: branchKeys.chargeRule,
    enabled,
    queryFn: async () =>
      ((await fetchQuery("/vendor/delivery-slots/charge-rules", { method: "GET" })) as {
        rule: ChargeRule | null;
      }).rule,
  });

export type DeliveryRequest = {
  postal_code: string;
  requests: number;
  customers: number;
  last_requested_at: string;
};

export const useDeliveryRequests = (days = 30) => {
  const sellerId = useSellerId();
  return useQuery({
    queryKey: branchKeys.requests(sellerId ?? "", days),
    enabled: !!sellerId,
    queryFn: async () =>
      ((await fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-requests`, {
        method: "GET",
        query: { days },
      })) as { requests: DeliveryRequest[] }).requests,
  });
};

export type PincodeCheck = {
  deliverable: boolean;
  location_id: string | null;
  location_name: string | null;
  reason?: string;
  covering_branches: Array<{ id: string; name: string; distance_km: number | null; skipped: BranchSkipReason | null }>;
  nearest_branch: { id: string; name: string; distance_km: number } | null;
};

export const useCheckPincode = () => {
  const sellerId = useSellerId();
  return useMutation({
    mutationFn: async (postal_code: string) =>
      (await fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-areas-test`, {
        method: "POST",
        body: { postal_code },
      })) as PincodeCheck,
  });
};

/** Everything that changes when a branch's setup changes. */
const useInvalidateBranches = () => {
  const queryClient = useQueryClient();
  const sellerId = useSellerId();
  return (locationId?: string) => {
    queryClient.invalidateQueries({ queryKey: branchKeys.list(sellerId ?? "") });
    queryClient.invalidateQueries({ queryKey: branchKeys.coverage(sellerId ?? "") });
    queryClient.invalidateQueries({ queryKey: stockLocationsQueryKeys.all });
    if (locationId) queryClient.invalidateQueries({ queryKey: branchKeys.slots(locationId) });
  };
};

export type BranchUpdate = UpdateStoreLocationPayload & {
  is_online_enabled?: boolean;
  orders_paused?: boolean;
  orders_paused_until?: string | null;
  opening_hours?: Branch["opening_hours"];
  prep_minutes?: number;
  within12h_capacity?: number | null;
};

export const useUpdateBranch = () => {
  const sellerId = useSellerId();
  const invalidate = useInvalidateBranches();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: BranchUpdate }) =>
      updateStoreLocation(sellerId!, id, body as UpdateStoreLocationPayload),
    onSuccess: (_, { id }) => invalidate(id),
  });
};

export const useCreateBranch = () => {
  const sellerId = useSellerId();
  const invalidate = useInvalidateBranches();
  return useMutation({
    mutationFn: (body: CreateStoreLocationPayload & { copy_from_location_id?: string }) =>
      createStoreLocation(sellerId!, body as CreateStoreLocationPayload),
    onSuccess: () => invalidate(),
  });
};

export const useDeleteBranch = () => {
  const sellerId = useSellerId();
  const invalidate = useInvalidateBranches();
  return useMutation({
    mutationFn: (id: string) => deleteStoreLocation(sellerId!, id),
    onSuccess: () => invalidate(),
  });
};

export type TemplateUpsert = Omit<SlotTemplate, "id">;

export const useSaveSlotTemplates = (locationId: string) => {
  const invalidate = useInvalidateBranches();
  return useMutation({
    mutationFn: (body: { upsert: TemplateUpsert[]; delete: string[] }) =>
      fetchQuery(`/vendor/delivery-slots/locations/${locationId}/templates/batch`, {
        method: "POST",
        body,
      }),
    onSuccess: () => invalidate(locationId),
  });
};

export const useSaveOverride = (locationId: string) => {
  const invalidate = useInvalidateBranches();
  return useMutation({
    mutationFn: (body: { date: string; is_closed: boolean; capacity_override: number | null }) =>
      fetchQuery(`/vendor/delivery-slots/locations/${locationId}/overrides`, { method: "POST", body }),
    onSuccess: () => invalidate(locationId),
  });
};

export const useDeleteOverride = (locationId: string) => {
  const invalidate = useInvalidateBranches();
  return useMutation({
    mutationFn: (overrideId: string) =>
      fetchQuery(`/vendor/delivery-slots/locations/${locationId}/overrides/${overrideId}`, {
        method: "DELETE",
      }),
    onSuccess: () => invalidate(locationId),
  });
};

export const useSaveChargeRule = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rule: ChargeRule) =>
      fetchQuery("/vendor/delivery-slots/charge-rules", { method: "POST", body: rule }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: branchKeys.chargeRule }),
  });
};
