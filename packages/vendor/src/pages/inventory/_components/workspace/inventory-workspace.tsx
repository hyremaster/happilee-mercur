import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, Container, Heading, Input, Select, Text } from "@medusajs/ui";
import type { InventoryOverviewRow, InventoryOverviewView } from "@mercurjs/types";

import { useDate } from "@hooks/use-date";

import { ProductThumb } from "../../../products/_components/workspace/product-thumb";
import { StockCell } from "../../../products/_components/workspace/stock-cell";
import { useInventoryOverview, type InventoryOverviewParams } from "../../_lib/overview-api";
import { InventoryListCreateButton } from "../inventory-list-header";

const PAGE = 50;
const VIEWS: InventoryOverviewView[] = ["all", "low", "out"];
const ALL_BRANCHES = "all";

/** Stock per item in the Products style: on the shelf, held for orders and can be sold. */
export const InventoryWorkspace = () => {
  const { t } = useTranslation();
  const { getRelativeDate } = useDate();
  const [params, setParams] = useState<InventoryOverviewParams>({ view: "all", q: "", location_id: "", limit: PAGE, offset: 0 });
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, error } = useInventoryOverview(params);

  useEffect(() => {
    const id = setTimeout(() => setParams((p) => (p.q === search ? p : { ...p, q: search, offset: 0 })), 250);
    return () => clearTimeout(id);
  }, [search]);

  if (isError) throw error;

  const set = (patch: Partial<InventoryOverviewParams>) => setParams((p) => ({ ...p, offset: 0, ...patch }));
  const rows = data?.rows ?? [];
  const branches = data?.branches ?? [];
  const oneBranch = !!params.location_id || branches.length === 1;
  const hasFilters = !!(params.q || params.location_id || params.view !== "all");

  return (
    <div className="flex flex-col gap-y-3" data-testid="inventory-workspace">
      <Container className="flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <Heading>{t("inventory.domain")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {data ? t("inventoryWorkspace.total", { count: data.counts.total }) : " "}
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {data && (
            <Text size="small" className="text-ui-fg-subtle">
              {data.source.synced && data.source.last_synced_at
                ? t("inventoryWorkspace.fromPos", { when: getRelativeDate(data.source.last_synced_at) })
                : t("inventoryWorkspace.fromPanel")}
            </Text>
          )}
          <InventoryListCreateButton />
        </div>
      </Container>

      <Container className="divide-y p-0">
        <div role="tablist" aria-label={t("inventoryWorkspace.viewsLabel")} className="flex flex-wrap gap-x-1 px-4">
          {VIEWS.map((v) => {
            const on = params.view === v;
            return (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => set({ view: v })}
                className={`txt-compact-small border-b-2 px-3 py-3 ${on ? "border-ui-fg-base text-ui-fg-base font-medium" : "text-ui-fg-subtle border-transparent"}`}
              >
                {t(`inventoryWorkspace.views.${v !== "all" && oneBranch ? `${v}One` : v}`)}{" "}
                {data ? (
                  <span className="text-ui-fg-muted">{data.counts.views[v]}</span>
                ) : (
                  <span aria-hidden className="bg-ui-bg-component inline-block h-3 w-6 animate-pulse rounded align-middle" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="min-w-[220px] flex-1">
            <Input
              size="small"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("inventoryWorkspace.search")}
              aria-label={t("inventoryWorkspace.search")}
            />
          </div>
          {branches.length > 1 && (
            <Select size="small" value={params.location_id || ALL_BRANCHES} onValueChange={(v) => set({ location_id: v === ALL_BRANCHES ? "" : v })}>
              <Select.Trigger className="w-[190px]" aria-label={t("inventoryWorkspace.branch")}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={ALL_BRANCHES}>{t("inventoryWorkspace.allBranches")}</Select.Item>
                {branches.map((b) => (
                  <Select.Item key={b.id} value={b.id}>{b.name}</Select.Item>
                ))}
              </Select.Content>
            </Select>
          )}
          {hasFilters && (
            <Button size="small" variant="transparent" onClick={() => { setSearch(""); set({ q: "", location_id: "", view: "all" }); }}>
              {t("productWorkspace.clearFilters")}
            </Button>
          )}
        </div>

        {isLoading && !data ? (
          <div className="text-ui-fg-subtle txt-small px-4 py-10 text-center">{t("inventoryWorkspace.loading")}</div>
        ) : rows.length === 0 ? (
          <div className="text-ui-fg-subtle txt-small px-4 py-10 text-center">{t(hasFilters ? "inventoryWorkspace.noMatch" : "inventoryWorkspace.empty")}</div>
        ) : (
          <table className="w-full table-fixed border-separate border-spacing-0 max-md:block">
            <thead className="max-md:hidden">
              <tr className="bg-ui-bg-subtle text-ui-fg-subtle txt-compact-small whitespace-nowrap text-left">
                <th scope="col" className="w-[46%] px-6 py-2 font-normal">{t("productWorkspace.table.product")}</th>
                <th scope="col" className="w-[15%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockTab.shelf")}</th>
                <th scope="col" className="w-[17%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockTab.held")}</th>
                <th scope="col" className="w-[22%] py-2 pl-12 pr-4 font-normal">{t("productWorkspace.stockTab.canSell")}</th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {rows.map((r) => (
                <StockRow key={r.id} row={r} />
              ))}
            </tbody>
          </table>
        )}

        <div className="text-ui-fg-subtle txt-compact-small flex items-center justify-between gap-2 px-4 py-3">
          <span>{data ? t("productWorkspace.showing", { from: data.count ? params.offset + 1 : 0, to: Math.min(params.offset + PAGE, data.count), count: data.count }) : ""}</span>
          <span className="flex gap-2">
            <Button size="small" variant="secondary" disabled={params.offset === 0} onClick={() => setParams((p) => ({ ...p, offset: Math.max(p.offset - PAGE, 0) }))}>{t("productWorkspace.prevPage")}</Button>
            <Button size="small" variant="secondary" disabled={!data || params.offset + PAGE >= data.count} onClick={() => setParams((p) => ({ ...p, offset: p.offset + PAGE }))}>{t("productWorkspace.nextPage")}</Button>
          </span>
        </div>
      </Container>
    </div>
  );
};

/** A table row; on a phone the cells stack with their labels. */
const StockRow = ({ row }: { row: InventoryOverviewRow }) => {
  const { t } = useTranslation();
  // The UI library's stylesheet loads later, so phone overrides need "!".
  const number = "border-ui-border-base txt-small border-t px-2 py-3 text-right max-md:flex max-md:justify-between max-md:!border-t-0 max-md:!px-0 max-md:!py-1";
  return (
    <tr className="hover:bg-ui-bg-base-hover align-top max-md:block max-md:px-4 max-md:pb-3" data-testid={`inventory-row-${row.id}`}>
      <th scope="row" className="border-ui-border-base border-t px-6 py-2.5 text-left font-normal max-md:block max-md:!px-0">
        <Link to={row.id} className="flex items-start gap-x-3">
          <ProductThumb row={row} size="small" />
          <span className="flex min-w-0 flex-col">
            <Text size="small" weight="plus" className="truncate">{row.title}</Text>
            <Text size="xsmall" className="text-ui-fg-subtle truncate">{row.sku ?? "—"}</Text>
          </span>
        </Link>
      </th>
      <td className={number}>
        <span className="text-ui-fg-subtle md:hidden">{t("productWorkspace.stockTab.shelf")}</span>
        {row.stocked_total}
      </td>
      <td className={number}>
        <span className="text-ui-fg-subtle md:hidden">{t("productWorkspace.stockTab.held")}</span>
        {row.reserved_total || "—"}
      </td>
      <td className="border-ui-border-base border-t py-2 pl-12 pr-4 max-md:block max-md:!border-t-0 max-md:!px-1.5 max-md:!py-0">
        <StockCell row={row} to={row.id} linkLabel={t("inventoryWorkspace.openStock")} />
      </td>
    </tr>
  );
};
