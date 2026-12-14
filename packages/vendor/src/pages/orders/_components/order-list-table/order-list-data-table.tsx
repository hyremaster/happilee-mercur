import { clx } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { _DataTable } from "@components/table/data-table/data-table";
import { useOrders } from "@hooks/api/orders";
import { useOrderTableColumns } from "@hooks/table/columns/use-order-table-columns";
import { useOrderTableFilters } from "@hooks/table/filters";
import { useOrderTableQuery } from "@hooks/table/query/use-order-table-query";
import { useDataTable } from "@hooks/use-data-table";

const PAGE_SIZE = 10;

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "canceled", label: "Canceled" },
] as const;

export const OrderListDataTable = () => {
  const { t } = useTranslation();
  const [urlParams, setUrlParams] = useSearchParams();
  const { raw, searchParams } = useOrderTableQuery({
    pageSize: PAGE_SIZE,
  });

  const activeTab = raw.status_group || "all";

  const handleTabChange = (tabKey: string) => {
    const next = new URLSearchParams(urlParams);
    if (tabKey === "all") {
      next.delete("status_group");
    } else {
      next.set("status_group", tabKey);
    }
    next.delete("offset");
    setUrlParams(next);
  };

  const { orders, count, isError, error, isLoading } = useOrders({
    fields: [
      "id",
      "status",
      "created_at",
      "email",
      "display_id",
      "custom_display_id",
      "payment_status",
      "fulfillment_status",
      "total",
      "currency_code",
      "*customer",
      "*payment_collections",
    ].join(","),
    ...searchParams,
  });

  const columns = useOrderTableColumns({});
  const filters = useOrderTableFilters();

  const { table } = useDataTable({
    data: orders ?? [],
    columns,
    enablePagination: true,
    count: count,
    pageSize: PAGE_SIZE,
  });

  if (isError) {
    throw error;
  }

  return (
    <div className="divide-y">
      <div
        role="tablist"
        aria-label="Order status tabs"
        className="flex items-center gap-1 overflow-x-auto px-6 py-2.5"
      >
        {STATUS_TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleTabChange(tab.key)}
              className={clx(
                "txt-compact-small-plus rounded-md px-3 py-1.5 transition-colors",
                isSelected
                  ? "bg-ui-bg-subtle text-ui-fg-base shadow-borders-base"
                  : "text-ui-fg-subtle hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <_DataTable
        columns={columns}
        table={table}
        pagination
        search
        filters={filters}
        navigateTo={(row) => `/orders/${row.original.id}`}
        count={count}
        isLoading={isLoading}
        pageSize={PAGE_SIZE}
        orderBy={[
          {
            key: "display_id",
            label: t("orders.fields.displayId"),
          },
          {
            key: "created_at",
            label: t("fields.createdAt"),
          },
          {
            key: "updated_at",
            label: t("fields.updatedAt"),
          },
        ]}
        queryObject={raw}
        noRecords={{
          message: t("orders.list.noRecordsMessage"),
        }}
      />
    </div>
  );
};
