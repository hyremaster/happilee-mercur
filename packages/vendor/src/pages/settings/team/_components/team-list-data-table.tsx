import { useMemo, useState } from "react";

import { PencilSquare, Trash } from "@medusajs/icons";
import { Badge, Input, Select, Table, Text, Tooltip, clx, toast, usePrompt } from "@medusajs/ui";
import { SellerMemberDTO } from "@mercurjs/types";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { ActionMenu } from "@components/common/action-menu";
import {
  useMe,
  useRemoveSellerMember,
  useSellerMembers,
  useStockLocations,
  useVendorAccess,
  useVendorRoles,
} from "@hooks/api";

import { avatarTone, initialsOf, isInactive, lastSeenText, memberName } from "./team-format";

type MemberRow = SellerMemberDTO & { last_seen_at?: string | null };

/** Everyone in the store: search, filter by role, see branches and last activity. */
export const TeamListDataTable = () => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const { seller_members = [], isPending, isError, error } = useSellerMembers(
    sellerId!,
    { limit: 500 });
  const { roles = [] } = useVendorRoles();
  const { stock_locations = [] } = useStockLocations({ limit: 500, fields: "id,name" });

  const roleById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const branchNames = useMemo(
    () => new Map((stock_locations as { id: string; name: string }[]).map((l) => [l.id, l.name])),
    [stock_locations]
  );

  if (isError) {
    throw error;
  }

  const query = q.trim().toLowerCase();
  const rows = (seller_members as MemberRow[])
    .filter((row) => roleFilter === "all" || row.role_id === roleFilter || (roleFilter === "owner" && row.is_owner))
    .filter((row) => {
      if (!query) return true;
      const text = `${memberName(row.member)} ${row.member?.email ?? ""}`.toLowerCase();
      return text.includes(query);
    })
    .sort((a, b) => Number(b.is_owner) - Number(a.is_owner));

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 px-6 py-3">
        <div className="min-w-[220px] flex-1">
          <Input
            type="search"
            size="small"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("team.searchPeople")}
            aria-label={t("team.searchPeople")}
          />
        </div>
        <div className="w-48">
          <Select size="small" value={roleFilter} onValueChange={setRoleFilter}>
            <Select.Trigger aria-label={t("fields.role")}>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="all">{t("team.allRoles")}</Select.Item>
              {roles.map((role) => (
                <Select.Item key={role.id} value={role.id}>
                  {role.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell className="w-[36%]">{t("users.columns.user")}</Table.HeaderCell>
              <Table.HeaderCell className="w-[18%]">{t("users.columns.role")}</Table.HeaderCell>
              <Table.HeaderCell className="w-[22%]">{t("users.columns.branches")}</Table.HeaderCell>
              <Table.HeaderCell className="w-[16%]">{t("team.lastActive")}</Table.HeaderCell>
              <Table.HeaderCell className="w-[8%]">
                <span className="sr-only">{t("actions.edit")}</span>
              </Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.map((row) => {
              const role = row.role_id ? roleById.get(row.role_id) : undefined;
              const name = memberName(row.member);
              const isYou = row.id === seller_member?.id;
              const seen = lastSeenText(t, row.last_seen_at);
              const branchList = (row.location_ids ?? []).map((id) => branchNames.get(id) ?? id);
              return (
                <Table.Row key={row.id}>
                  <Table.Cell>
                    <div className="flex items-center gap-x-3 py-1.5">
                      <span
                        aria-hidden
                        className={clx(
                          "flex size-8 shrink-0 items-center justify-center rounded-full txt-compact-xsmall-plus",
                          avatarTone(row.member?.email ?? row.id)
                        )}
                      >
                        {initialsOf(name)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-x-1.5">
                          <Text size="small" weight="plus" className="truncate">
                            {name}
                          </Text>
                          {row.is_owner && (
                            <Badge size="2xsmall" color="grey">
                              {t("users.owner")}
                            </Badge>
                          )}
                          {isYou && (
                            <Badge size="2xsmall" color="blue">
                              {t("users.you")}
                            </Badge>
                          )}
                        </div>
                        {name !== row.member?.email && (
                          <Text size="xsmall" className="truncate text-ui-fg-subtle">
                            {row.member?.email}
                          </Text>
                        )}
                      </div>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={role && !role.is_system ? "purple" : "grey"}>
                      {row.is_owner ? t("users.owner") : role?.name ?? "-"}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>
                    {row.is_owner || row.location_access !== "selected" ? (
                      <Text size="small" className="text-ui-fg-subtle">
                        {t("users.allBranches")}
                      </Text>
                    ) : (
                      <Text size="small" className="truncate text-ui-fg-subtle" title={branchList.join(", ")}>
                        {branchList.slice(0, 2).join(", ")}
                        {branchList.length > 2 ? ` +${branchList.length - 2}` : ""}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    {seen ? (
                      <Text
                        size="small"
                        className={isInactive(row.last_seen_at) ? "text-ui-fg-muted" : "text-ui-fg-base"}
                      >
                        {seen}
                      </Text>
                    ) : (
                      <Tooltip content={t("team.lastSeen.unknownHint")}>
                        <Text size="small" className="text-ui-fg-muted">
                          {t("team.lastSeen.unknown")}
                        </Text>
                      </Tooltip>
                    )}
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <MemberActions member={row} sellerId={sellerId!} isYou={isYou} />
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
        {!isPending && rows.length === 0 && (
          <div className="px-6 py-10 text-center">
            <Text size="small" className="text-ui-fg-subtle">
              {query || roleFilter !== "all" ? t("team.noMatches") : t("users.list.empty.description")}
            </Text>
          </div>
        )}
      </div>
    </div>
  );
};

const MemberActions = ({
  member,
  sellerId,
  isYou,
}: {
  member: MemberRow;
  sellerId: string;
  isYou: boolean;
}) => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const { can } = useVendorAccess();
  const { mutateAsync: removeMember } = useRemoveSellerMember(sellerId, member.id);
  const name = memberName(member.member);

  if (member.is_owner || isYou) {
    return null;
  }

  const handleRemove = async () => {
    const confirmed = await prompt({
      title: t("team.remove.title", { name }),
      description: t("team.remove.description"),
      confirmText: t("actions.remove"),
      cancelText: t("actions.cancel"),
    });
    if (!confirmed) return;
    try {
      await removeMember();
      toast.success(t("users.deleteUserSuccess", { name }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const actions = [
    ...(can("seller_member:update")
      ? [{ icon: <PencilSquare />, label: t("users.editAccess"), to: `${member.id}/access` }]
      : []),
    ...(can("seller_member:delete")
      ? [{ icon: <Trash />, label: t("team.remove.action"), onClick: handleRemove }]
      : []),
  ];

  if (!actions.length) {
    return null;
  }

  if (actions.length === 1 && actions[0].to) {
    return (
      <Link to={actions[0].to} className="txt-compact-small-plus text-ui-fg-interactive">
        {t("team.manage")}
      </Link>
    );
  }

  return <ActionMenu groups={[{ actions }]} />;
};
