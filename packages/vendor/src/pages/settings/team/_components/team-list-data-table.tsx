import { useMemo } from "react";

import { PencilSquare, Trash } from "@medusajs/icons";
import { keepPreviousData } from "@tanstack/react-query";
import { createColumnHelper } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Badge, toast } from "@medusajs/ui";

import { ActionMenu } from "@components/common/action-menu";
import { _DataTable } from "@components/table/data-table";
import { DateCell } from "@components/table/table-cells/common/date-cell";
import {
  useMe,
  useSellerMembers,
  useRemoveSellerMember,
  useStockLocations,
  useVendorAccess,
  useVendorRoles,
} from "@hooks/api";
import { useMemberTableQuery } from "@hooks/table/query";
import { useDataTable } from "@hooks/use-data-table";
import { SellerMemberDTO } from "@mercurjs/types";

const PAGE_SIZE = 20;

export const TeamListDataTable = () => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const { searchParams, raw } = useMemberTableQuery({ pageSize: PAGE_SIZE });
  const { seller_members, count, isPending, isError, error } = useSellerMembers(
    sellerId!,
    searchParams,
    {
      placeholderData: keepPreviousData,
      enabled: !!sellerId,
    },
  );

  const columns = useColumns(sellerId!, seller_member?.id);

  const { table } = useDataTable({
    data: (seller_members as SellerMemberDTO[]) ?? [],
    columns,
    enablePagination: true,
    count,
    pageSize: PAGE_SIZE,
    getRowId: (row) => row.id,
  });

  if (isError) {
    throw error;
  }

  return (
    <_DataTable
      table={table}
      columns={columns}
      count={count}
      pageSize={PAGE_SIZE}
      pagination
      isLoading={isPending}
      queryObject={raw}
      orderBy={[
        { key: "created_at", label: t("fields.createdAt") },
        { key: "updated_at", label: t("fields.updatedAt") },
      ]}
      noRecords={{
        message: t("users.list.empty.description"),
      }}
    />
  );
};

const columnHelper = createColumnHelper<SellerMemberDTO>();

const useColumns = (sellerId: string, mySellerMemberId?: string) => {
  const { t } = useTranslation();
  const { roles = [] } = useVendorRoles();
  const { stock_locations = [] } = useStockLocations({ limit: 500, fields: "id,name" });

  const roleNames = useMemo(
    () => new Map(roles.map((role) => [role.id, role.name])),
    [roles]
  );
  const branchNames = useMemo(
    () =>
      new Map(
        (stock_locations as { id: string; name: string }[]).map((l) => [l.id, l.name])
      ),
    [stock_locations]
  );

  return useMemo(
    () => [
      columnHelper.accessor("member.email", {
        header: () => (
          <div className="flex h-full w-full items-center">
            <span>{t("users.columns.user")}</span>
          </div>
        ),
        cell: ({ row }) => {
          const isYou = row.original.id === mySellerMemberId;
          return (
            <div className="flex size-full items-center gap-x-2 overflow-hidden">
              <span className="truncate">{row.original.member?.email}</span>
              {row.original.is_owner && (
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
          );
        },
      }),
      columnHelper.accessor("role_id", {
        header: () => (
          <div className="flex h-full w-full items-center">
            <span>{t("users.columns.role")}</span>
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex size-full items-center overflow-hidden">
            <span className="truncate">{roleNames.get(row.original.role_id) ?? "-"}</span>
          </div>
        ),
      }),
      columnHelper.display({
        id: "branches",
        header: () => (
          <div className="flex h-full w-full items-center">
            <span>{t("users.columns.branches")}</span>
          </div>
        ),
        cell: ({ row }) => {
          const member = row.original;
          if (member.is_owner || member.location_access !== "selected") {
            return (
              <Badge size="2xsmall" color="blue">
                {t("users.allBranches")}
              </Badge>
            );
          }
          const names = (member.location_ids ?? []).map((id) => branchNames.get(id) ?? id);
          return (
            <div className="flex size-full items-center overflow-hidden">
              <span className="truncate" title={names.join(", ")}>
                {names.slice(0, 2).join(", ")}
                {names.length > 2 ? ` +${names.length - 2}` : ""}
              </span>
            </div>
          );
        },
      }),
      columnHelper.accessor("created_at", {
        header: () => (
          <div className="flex h-full w-full items-center">
            <span>{t("fields.createdAt")}</span>
          </div>
        ),
        cell: ({ getValue }) => {
          const date = getValue();
          return <DateCell date={date ? new Date(date) : null} />;
        },
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => (
          <MemberActions
            member={row.original}
            sellerId={sellerId}
            isYou={row.original.id === mySellerMemberId}
          />
        ),
      }),
    ],
    [t, sellerId, mySellerMemberId, roleNames, branchNames]
  );
};

const MemberActions = ({
  member,
  sellerId,
  isYou,
}: {
  member: SellerMemberDTO;
  sellerId: string;
  isYou: boolean;
}) => {
  const { t } = useTranslation();
  const { can } = useVendorAccess();
  const { mutateAsync: removeMember } = useRemoveSellerMember(sellerId, member.id);

  if (member.is_owner || isYou) {
    return null;
  }

  const handleRemove = async () => {
    try {
      await removeMember();
      toast.success(
        t("users.deleteUserSuccess", {
          name: member.member?.email,
        })
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const actions = [
    ...(can("seller_member:update")
      ? [{ icon: <PencilSquare />, label: t("users.editAccess"), to: `${member.id}/access` }]
      : []),
    ...(can("seller_member:delete")
      ? [{ icon: <Trash />, label: t("actions.remove"), onClick: handleRemove }]
      : []),
  ];

  if (!actions.length) {
    return null;
  }

  return <ActionMenu groups={[{ actions }]} />;
};
