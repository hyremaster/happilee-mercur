import { Text } from "@medusajs/ui";
import { SellerMemberDTO, SellerRole } from "@mercurjs/types";
import { useTranslation } from "react-i18next";

import { useInvites, useMe, useSellerMembers } from "@hooks/api";

import { isInactive } from "./team-format";

type MemberRow = SellerMemberDTO & { last_seen_at?: string | null };

const DAY = 24 * 60 * 60 * 1000;

/** People, pending invites, administrators, and people who need a look. */
export const TeamStats = () => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const { seller_members = [] } = useSellerMembers(sellerId!, { limit: 500 });
  const { member_invites = [] } = useInvites(sellerId!, { limit: 200 });

  const members = seller_members as MemberRow[];
  const invites = member_invites as { expires_at: string }[];
  const now = Date.now();
  const pending = invites.filter((invite) => new Date(invite.expires_at).getTime() > now).length;
  const activeToday = members.filter(
    (m) => m.last_seen_at && now - new Date(m.last_seen_at).getTime() < DAY
  ).length;
  const admins = members.filter(
    (m) => m.is_owner || m.role_id === SellerRole.SELLER_ADMINISTRATION
  ).length;
  const inactive = members.filter((m) => isInactive(m.last_seen_at)).length;

  const stats = [
    { label: t("team.stats.people"), value: members.length, hint: t("team.stats.activeToday", { count: activeToday }) },
    { label: t("team.stats.pending"), value: pending, hint: t("team.stats.expired", { count: invites.length - pending }) },
    { label: t("team.stats.admins"), value: admins, hint: t("team.stats.adminsHint") },
    { label: t("team.stats.attention"), value: inactive, hint: t("team.stats.attentionHint"), warn: inactive > 0 },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 px-6 py-4 lg:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="rounded-lg border border-ui-border-base px-3 py-2">
          <Text size="small" className="text-ui-fg-subtle">
            {stat.label}
          </Text>
          <Text
            size="xlarge"
            weight="plus"
            className={stat.warn ? "text-ui-tag-orange-text" : "text-ui-fg-base"}
          >
            {stat.value}
          </Text>
          <Text size="xsmall" className="text-ui-fg-muted">
            {stat.hint}
          </Text>
        </div>
      ))}
    </div>
  );
};
