import { useState } from "react";

import { Button, Container, Heading, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { NoAccess } from "@components/common/no-access";
import { SingleColumnPage } from "@components/layout/pages";
import { TeamActivity, useMe, useTeamActivity, useVendorAccess } from "@hooks/api";

import { UsersTabs } from "../_components/users-tabs";

const PAGE = 50;

const when = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** One activity row as a sentence. */
const useSentence = () => {
  const { t } = useTranslation();
  return (row: TeamActivity) => {
    const details = row.details ?? {};
    const subject = row.subject_label ?? t("team.activity.someone");
    if (row.action === "access_changed") {
      const from = details.from_role as string | null | undefined;
      const to = details.to_role as string | null | undefined;
      if (from && to) return t("team.activity.roleChanged", { subject, from, to });
      return t("team.activity.access_changed", { subject });
    }
    if (row.action === "invite_sent" && details.role) {
      return t("team.activity.invite_sent_as", { subject, role: details.role as string });
    }
    if (row.action === "role_deleted" && details.moved_to) {
      return t("team.activity.role_deleted_moved", { subject, to: details.moved_to as string });
    }
    return t(`team.activity.${row.action}`, { subject });
  };
};

/** Settings › Users › Activity: who invited, removed or changed whom, and when. */
const ActivityPage = () => {
  const { t } = useTranslation();
  const { access, can } = useVendorAccess();
  const { seller_member } = useMe();
  const [limit, setLimit] = useState(PAGE);
  const { activities = [], count = 0, isPending } = useTeamActivity(seller_member?.seller?.id, limit);
  const sentence = useSentence();

  if (access && !can("seller_member:read")) {
    return (
      <SingleColumnPage hasOutlet={false}>
        <NoAccess />
      </SingleColumnPage>
    );
  }

  return (
    <SingleColumnPage hasOutlet={false}>
      <UsersTabs />
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h2">{t("team.tabs.activity")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("team.activity.hint")}
          </Text>
        </div>
        {activities.map((row) => (
          <div key={row.id} className="grid grid-cols-[140px_1fr] gap-x-4 px-6 py-3">
            <Text size="small" className="text-ui-fg-subtle">
              {when(row.created_at)}
            </Text>
            <Text size="small">
              <span className="font-medium">{row.actor_label ?? t("team.activity.system")}</span>{" "}
              {sentence(row)}
            </Text>
          </div>
        ))}
        {!isPending && activities.length === 0 && (
          <div className="px-6 py-10 text-center">
            <Text size="small" className="text-ui-fg-subtle">
              {t("team.activity.none")}
            </Text>
          </div>
        )}
        {activities.length < count && (
          <div className="flex justify-center px-6 py-3">
            <Button size="small" variant="secondary" onClick={() => setLimit(limit + PAGE)}>
              {t("team.activity.more")}
            </Button>
          </div>
        )}
      </Container>
    </SingleColumnPage>
  );
};

export const Component = ActivityPage;
