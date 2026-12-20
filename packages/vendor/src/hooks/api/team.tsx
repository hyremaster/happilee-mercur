import { useMutation, useQuery } from "@tanstack/react-query";

import { fetchQuery } from "../../lib/client";
import { queryClient } from "../../lib/query-client";
import { queryKeysFactory } from "../../lib/query-key-factory";
import { invitesQueryKeys } from "./invites";
import { membersQueryKeys } from "./members";

export type TeamActivityAction =
  | "invite_sent"
  | "invite_resent"
  | "invite_cancelled"
  | "member_joined"
  | "access_changed"
  | "member_removed"
  | "role_created"
  | "role_updated"
  | "role_deleted"
  | "ownership_transferred";

export type TeamActivity = {
  id: string;
  action: TeamActivityAction;
  actor_member_id: string | null;
  actor_label: string | null;
  subject_label: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

export type TeamInvite = {
  id: string;
  email: string;
  token?: string;
  expires_at: string;
};

export const teamActivityQueryKeys = queryKeysFactory("team_activity");

const refreshTeam = () => {
  queryClient.invalidateQueries({ queryKey: invitesQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: membersQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: teamActivityQueryKeys.all });
};

/** The store's team activity, newest first. */
export const useTeamActivity = (sellerId: string | undefined, limit = 50, offset = 0) => {
  const { data, ...rest } = useQuery<{ activities: TeamActivity[]; count: number }>({
    queryKey: teamActivityQueryKeys.list({ sellerId, limit, offset }),
    queryFn: () =>
      fetchQuery(`/vendor/sellers/${sellerId}/team/activity`, {
        method: "GET",
        query: { limit, offset },
      }),
    enabled: !!sellerId,
  });
  return { ...data, ...rest };
};

/** Invite one or more people with the same role and branches. */
export const useInviteMembers = (sellerId: string | undefined) =>
  useMutation<
    { member_invites: TeamInvite[] },
    Error,
    {
      emails: string[];
      role_id: string;
      location_access: "all" | "selected";
      location_ids: string[] | null;
    }
  >({
    mutationFn: (body) =>
      fetchQuery(`/vendor/sellers/${sellerId}/members`, { method: "POST", body }),
    onSuccess: refreshTeam,
  });

/** Send an invite again: new link valid for 7 more days. */
export const useResendInvite = (sellerId: string | undefined) =>
  useMutation<{ member_invite: TeamInvite }, Error, string>({
    mutationFn: (inviteId) =>
      fetchQuery(`/vendor/sellers/${sellerId}/members/invites/${inviteId}/resend`, {
        method: "POST",
      }),
    onSuccess: refreshTeam,
  });

/** Cancel a pending invite. */
export const useCancelInvite = (sellerId: string | undefined) =>
  useMutation<unknown, Error, string>({
    mutationFn: (inviteId) =>
      fetchQuery(`/vendor/sellers/${sellerId}/members/invites/${inviteId}`, {
        method: "DELETE",
      }),
    onSuccess: refreshTeam,
  });

/** The owner hands the store to another member. */
export const useTransferOwnership = (sellerId: string | undefined) =>
  useMutation<unknown, Error, { seller_member_id: string; confirm_name: string }>({
    mutationFn: (body) =>
      fetchQuery(`/vendor/sellers/${sellerId}/team/ownership`, { method: "POST", body }),
    onSuccess: refreshTeam,
  });
