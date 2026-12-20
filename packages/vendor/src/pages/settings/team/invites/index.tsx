import { useMemo } from "react";

import { ArrowPath, Link as LinkIcon, Trash } from "@medusajs/icons";
import { Badge, Button, Container, Heading, Table, Text, toast, usePrompt } from "@medusajs/ui";
import { MemberInviteDTO } from "@mercurjs/types";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { ActionMenu } from "@components/common/action-menu";
import { NoAccess } from "@components/common/no-access";
import { SingleColumnPage } from "@components/layout/pages";
import {
  buildInviteUrl,
  useCancelInvite,
  useInviteLink,
  useInvites,
  useMe,
  useResendInvite,
  useStockLocations,
  useVendorAccess,
  useVendorRoles,
} from "@hooks/api";

import { UsersTabs } from "../_components/users-tabs";

const copy = async (url: string, done: string) => {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(done);
  } catch {
    toast.error(url);
  }
};

const dateText = (value: string | Date) =>
  new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Settings › Users › Invites: who was invited, and resend, copy link or cancel. */
const InvitesPage = () => {
  const { t } = useTranslation();
  const { access, can } = useVendorAccess();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const { member_invites = [], isPending } = useInvites(sellerId!, { limit: 200 });
  const { roles = [] } = useVendorRoles();
  const { stock_locations = [] } = useStockLocations({ limit: 500, fields: "id,name" });
  const resend = useResendInvite(sellerId);
  const cancel = useCancelInvite(sellerId);
  const link = useInviteLink(sellerId!);
  const prompt = usePrompt();

  const roleNames = useMemo(() => new Map(roles.map((r) => [r.id, r.name])), [roles]);
  const branchNames = useMemo(
    () => new Map((stock_locations as { id: string; name: string }[]).map((l) => [l.id, l.name])),
    [stock_locations]
  );

  if (access && !can("seller_member:read")) {
    return (
      <SingleColumnPage hasOutlet={false}>
        <NoAccess />
      </SingleColumnPage>
    );
  }

  const invites = (member_invites as MemberInviteDTO[]).slice().sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const canManage = can("seller_member:create");

  const onResend = async (invite: MemberInviteDTO) => {
    try {
      const { member_invite } = await resend.mutateAsync(invite.id);
      toast.success(t("team.invites.resent", { email: invite.email }));
      if (member_invite.token) {
        await copy(buildInviteUrl(member_invite.token), t("users.inviteLink.copied"));
      }
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const onCopy = async (invite: MemberInviteDTO) => {
    try {
      const { token } = await link.mutateAsync(invite.id);
      await copy(buildInviteUrl(token), t("users.inviteLink.copied"));
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const onCancel = async (invite: MemberInviteDTO) => {
    const ok = await prompt({
      title: t("team.invites.cancelTitle"),
      description: t("team.invites.cancelDescription", { email: invite.email }),
      confirmText: t("team.invites.cancel"),
      cancelText: t("actions.cancel"),
    });
    if (!ok) return;
    try {
      await cancel.mutateAsync(invite.id);
      toast.success(t("team.invites.cancelled"));
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <SingleColumnPage hasOutlet={false}>
      <UsersTabs />
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div>
            <Heading level="h2">{t("team.tabs.invites")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("team.invites.hint")}
            </Text>
          </div>
          {canManage && (
            <Link to="/settings/users/invite">
              <Button size="small">{t("team.invitePeople")}</Button>
            </Link>
          )}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell className="w-[30%]">{t("team.invites.invited")}</Table.HeaderCell>
                <Table.HeaderCell className="w-[18%]">{t("fields.role")}</Table.HeaderCell>
                <Table.HeaderCell className="w-[16%]">{t("users.columns.branches")}</Table.HeaderCell>
                <Table.HeaderCell className="w-[10%]">{t("team.invites.sent")}</Table.HeaderCell>
                <Table.HeaderCell className="w-[14%]">{t("team.invites.status")}</Table.HeaderCell>
                <Table.HeaderCell className="w-[12%]">
                  <span className="sr-only">{t("actions.edit")}</span>
                </Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {invites.map((invite) => {
                const expired = new Date(invite.expires_at).getTime() < Date.now();
                const branches =
                  invite.location_access === "selected"
                    ? (invite.location_ids ?? []).map((id) => branchNames.get(id) ?? id).join(", ")
                    : t("users.allBranches");
                return (
                  <Table.Row key={invite.id}>
                    <Table.Cell>
                      <Text size="small" weight="plus" className="truncate">
                        {invite.email}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>{roleNames.get(invite.role_id) ?? "-"}</Table.Cell>
                    <Table.Cell>
                      <Text size="small" className="truncate text-ui-fg-subtle" title={branches}>
                        {branches}
                      </Text>
                    </Table.Cell>
                    <Table.Cell className="whitespace-nowrap">{dateText(invite.created_at)}</Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-col items-start gap-y-0.5 py-1.5">
                        <Badge size="2xsmall" color={expired ? "red" : "blue"} className="whitespace-nowrap">
                          {expired ? t("team.invites.expired") : t("team.invites.waiting")}
                        </Badge>
                        <Text size="xsmall" className="whitespace-nowrap text-ui-fg-subtle">
                          {t(expired ? "team.invites.expiredOn" : "team.invites.until", {
                            date: dateText(invite.expires_at),
                          })}
                        </Text>
                      </div>
                    </Table.Cell>
                    <Table.Cell className="text-right">
                      {canManage && (
                        <ActionMenu
                          groups={[
                            {
                              actions: [
                                { icon: <ArrowPath />, label: t("team.invites.resend"), onClick: () => onResend(invite) },
                                { icon: <LinkIcon />, label: t("users.copyInviteLink"), onClick: () => onCopy(invite) },
                              ],
                            },
                            {
                              actions: [
                                { icon: <Trash />, label: t("team.invites.cancel"), onClick: () => onCancel(invite) },
                              ],
                            },
                          ]}
                        />
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table>
          {!isPending && invites.length === 0 && (
            <div className="px-6 py-10 text-center">
              <Text size="small" className="text-ui-fg-subtle">
                {t("team.invites.none")}
              </Text>
            </div>
          )}
        </div>
      </Container>
    </SingleColumnPage>
  );
};

export const Component = InvitesPage;
