import { useMutation, useQuery } from "@tanstack/react-query";

import {
  HttpTypes,
  SellerMemberLocationAccess,
  VendorPermissionArea,
} from "@mercurjs/types";

import { fetchQuery } from "../../lib/client";
import { queryClient } from "../../lib/query-client";
import { queryKeysFactory } from "../../lib/query-key-factory";
import { invitesQueryKeys } from "./invites";
import { membersQueryKeys, useMe } from "./members";

export type VendorRole = {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permissions: string[];
  dormant_permissions: string[];
  member_count: number;
  /** The signed-in user may give this role. */
  assignable: boolean;
  /** The signed-in user may change or delete this role. */
  editable: boolean;
};

export type VendorPermissionsResponse = {
  areas: VendorPermissionArea[];
  unavailable: { resource: string; label: string }[];
  total: number;
};

export type RoleInput = {
  name?: string;
  description?: string | null;
  permissions?: string[];
};

export type MemberAccessInput = {
  role_id?: string;
  location_access?: SellerMemberLocationAccess;
  location_ids?: string[] | null;
};

export const rolesQueryKeys = queryKeysFactory("vendor_roles");
const PERMISSIONS_KEY = ["vendor_permissions"] as const;

const invalidateAccess = () => {
  queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: membersQueryKeys.all });
};

export const useVendorRoles = () => {
  const { data, ...rest } = useQuery<{ roles: VendorRole[] }>({
    queryKey: rolesQueryKeys.list(),
    queryFn: () => fetchQuery("/vendor/roles", { method: "GET" }),
  });
  return { roles: data?.roles, ...rest };
};

export const useVendorPermissions = () => {
  const { data, ...rest } = useQuery<VendorPermissionsResponse>({
    queryKey: PERMISSIONS_KEY,
    queryFn: () => fetchQuery("/vendor/permissions", { method: "GET" }),
    staleTime: 60_000,
  });
  return { ...data, ...rest };
};

export const useCreateRole = () =>
  useMutation<{ role: VendorRole }, Error, RoleInput>({
    mutationFn: (body) => fetchQuery("/vendor/roles", { method: "POST", body }),
    onSuccess: invalidateAccess,
  });

export const useUpdateRole = (id: string) =>
  useMutation<{ role: VendorRole }, Error, RoleInput>({
    mutationFn: (body) =>
      fetchQuery(`/vendor/roles/${id}`, { method: "POST", body }),
    onSuccess: invalidateAccess,
  });

export const useDeleteRole = (id: string) =>
  useMutation<unknown, Error, { reassign_to?: string }>({
    mutationFn: ({ reassign_to }) =>
      fetchQuery(`/vendor/roles/${id}`, {
        method: "DELETE",
        query: reassign_to ? { reassign_to } : undefined,
      }),
    onSuccess: invalidateAccess,
  });

export const useUpdateMemberAccess = (sellerId: string, sellerMemberId: string) =>
  useMutation<unknown, Error, MemberAccessInput>({
    mutationFn: (body) =>
      fetchQuery(`/vendor/sellers/${sellerId}/members/${sellerMemberId}`, {
        method: "POST",
        body,
      }),
    onSuccess: invalidateAccess,
  });

/**
 * What the signed-in member may do in the selected store. `can` answers for a
 * permission key (`resource:operation`); while loading it answers false.
 */
export const useVendorAccess = () => {
  const { access, isPending } = useMe() as {
    access?: HttpTypes.VendorMemberAccess;
    isPending: boolean;
  };
  const permissions = new Set(access?.permissions ?? []);
  return {
    access,
    isPending,
    can: (key: string) => permissions.has(key),
    canAny: (keys: string[]) => keys.some((key) => permissions.has(key)),
  };
};

/** Full join link for an invite token (the vendor panel's /invite page). */
export const buildInviteUrl = (token: string) =>
  `${window.location.origin}/invite?token=${encodeURIComponent(token)}`;

/** The join link of a pending invite (renewed first if it expired). */
export const useInviteLink = (sellerId: string) =>
  useMutation<{ token: string; expires_at: string; renewed?: boolean }, Error, string>({
    mutationFn: (inviteId) =>
      fetchQuery(`/vendor/sellers/${sellerId}/members/invites/${inviteId}/link`, {
        method: "POST",
      }),
    onSuccess: (data) => {
      if (data.renewed) {
        queryClient.invalidateQueries({ queryKey: invitesQueryKeys.all });
      }
    },
  });
