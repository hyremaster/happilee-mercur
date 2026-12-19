import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Popover, Text } from "@medusajs/ui";
import type { ProductOverviewRow } from "@mercurjs/types";

import { LOW_STOCK, shortBranchNames, stockStatus } from "../../_lib/readiness";

const PILL = {
  in: { box: "bg-ui-tag-green-bg text-ui-tag-green-text", dot: "bg-ui-tag-green-icon" },
  low: { box: "bg-ui-tag-orange-bg text-ui-tag-orange-text", dot: "bg-ui-tag-orange-icon" },
  out: { box: "bg-ui-tag-red-bg text-ui-tag-red-text", dot: "bg-ui-tag-red-icon" },
} as const;

/**
 * The Stock column: a status pill and how many branches have it. Hovering
 * (or focusing) shows every branch in a table; clicking keeps it open.
 */
export const StockCell = ({ row }: { row: Pick<ProductOverviewRow, "id" | "title" | "stock" | "available_total"> }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const status = stockStatus(row.stock);
  const names = useMemo(() => shortBranchNames(row.stock.map((s) => s.name)), [row.stock]);
  const branches = row.stock.map((s, i) => ({ ...s, short: names[i]! }));
  const stocked = branches.filter((s) => s.available > 0);
  const low = stocked.filter((s) => s.available <= LOW_STOCK);
  // Low branches first, then by what can be sold; branches with none go to one line.
  const ranked = [...stocked].sort((a, b) => {
    const al = a.available <= LOW_STOCK;
    const bl = b.available <= LOW_STOCK;
    return al === bl ? b.available - a.available : al ? -1 : 1;
  });
  const empty = branches.filter((s) => s.available === 0);
  const shelf = branches.reduce((a, s) => a + s.stocked, 0);
  const held = branches.reduce((a, s) => a + s.reserved, 0);
  const total = branches.length;

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), 120);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    if (!pinned) timer.current = window.setTimeout(() => setOpen(false), 150);
  };
  const close = () => {
    setPinned(false);
    setOpen(false);
  };

  const pill =
    status === "out"
      ? t("productWorkspace.stockCell.out")
      : t(status === "low" ? "productWorkspace.stockCell.low" : "productWorkspace.stockCell.in", { count: row.available_total });
  const coverage =
    status === "out"
      ? t("productWorkspace.stockCell.noBranch")
      : t("productWorkspace.stockCell.coverage", { count: stocked.length, total }) + (low.length ? ` · ${t("productWorkspace.stockCell.lowCount", { count: low.length })}` : "");

  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <Popover.Anchor asChild>
        <button
          type="button"
          onMouseEnter={show}
          onMouseLeave={hide}
          onFocus={() => setOpen(true)}
          onBlur={hide}
          onClick={() => {
            if (pinned) close();
            else {
              setPinned(true);
              setOpen(true);
            }
          }}
          aria-expanded={open}
          aria-label={t("productWorkspace.stockCell.aria", { title: row.title, summary: `${pill}, ${coverage}` })}
          className={`-mx-1.5 flex min-h-[44px] w-full flex-col items-start gap-y-1 rounded-md px-1.5 py-1 text-left transition-colors ${open ? "bg-ui-bg-base-pressed" : "hover:bg-ui-bg-base-hover"}`}
          data-testid={`stock-cell-${row.id}`}
        >
          <span className={`txt-compact-small-plus inline-flex items-center gap-x-1.5 rounded-full px-2 py-0.5 ${PILL[status].box}`}>
            <span aria-hidden className={`size-1.5 rounded-full ${PILL[status].dot}`} />
            {pill}
          </span>
          <span className="txt-compact-xsmall text-ui-fg-subtle">{coverage}</span>
        </button>
      </Popover.Anchor>
      <Popover.Content
        align="start"
        sideOffset={6}
        className="w-[420px] p-0"
        onMouseEnter={() => window.clearTimeout(timer.current)}
        onMouseLeave={hide}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        data-testid={`stock-card-${row.id}`}
      >
        <div className="border-ui-border-base border-b px-4 pb-3 pt-3">
          <div className="flex items-start justify-between gap-x-2">
            <div className="min-w-0">
              <Text size="small" weight="plus" className="truncate">{row.title}</Text>
              <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.stockCell.atBranches", { count: stocked.length, total })}</Text>
            </div>
            {pinned && (
              <button type="button" onClick={close} aria-label={t("productWorkspace.stockCell.close")} className="text-ui-fg-muted hover:text-ui-fg-base txt-compact-small px-1">✕</button>
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="bg-ui-bg-subtle rounded-md px-2 py-1.5">
              <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.stockTab.shelf")}</Text>
              <Text size="small" weight="plus">{shelf}</Text>
            </div>
            <div className="bg-ui-bg-subtle rounded-md px-2 py-1.5">
              <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.stockTab.held")}</Text>
              <Text size="small" weight="plus">{held}</Text>
            </div>
            <div className={`rounded-md px-2 py-1.5 ${PILL[status].box}`}>
              <Text size="xsmall">{t("productWorkspace.stockTab.canSell")}</Text>
              <Text size="small" weight="plus">{row.available_total}</Text>
            </div>
          </div>
        </div>

        <div className="max-h-[280px] overflow-y-auto px-4 py-2">
          {ranked.length > 0 && (
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="txt-compact-xsmall text-ui-fg-subtle text-left">
                  <th scope="col" className="w-[46%] py-1 pr-2 font-normal">{t("productWorkspace.stockTab.branch")}</th>
                  <th scope="col" className="w-[18%] px-2 py-1 text-right font-normal">{t("productWorkspace.stockCell.shelf")}</th>
                  <th scope="col" className="w-[18%] px-2 py-1 text-right font-normal">{t("productWorkspace.stockCell.held")}</th>
                  <th scope="col" className="w-[18%] py-1 pl-2 text-right font-normal">{t("productWorkspace.stockCell.canSell")}</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((s) => {
                  const isLow = s.available <= LOW_STOCK;
                  return (
                    <tr key={s.location_id} className="txt-compact-small">
                      <th scope="row" className="border-ui-border-base truncate border-t py-1.5 pr-2 text-left font-normal">
                        {s.short}
                        {isLow && <span className="text-ui-tag-orange-text txt-compact-xsmall ml-1.5">{t("productWorkspace.stockCell.lowTag")}</span>}
                      </th>
                      <td className="border-ui-border-base text-ui-fg-subtle border-t px-2 py-1.5 text-right">{s.stocked}</td>
                      <td className="border-ui-border-base text-ui-fg-muted border-t px-2 py-1.5 text-right">{s.reserved || "—"}</td>
                      <td className={`border-ui-border-base border-t py-1.5 pl-2 text-right font-medium ${isLow ? "text-ui-tag-orange-text" : ""}`}>{s.available}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {empty.length > 0 && (
            <Text size="xsmall" className="text-ui-fg-subtle py-2">
              {ranked.length
                ? t("productWorkspace.stockCell.emptyLine", { count: empty.length, names: empty.map((s) => s.short).join(", ") })
                : t("productWorkspace.stockCell.noneAnywhere", { count: empty.length })}
            </Text>
          )}
        </div>

        <div className="bg-ui-bg-subtle border-ui-border-base flex items-center justify-between gap-x-2 border-t px-4 py-2">
          <Text size="xsmall" className="text-ui-fg-subtle">{t(pinned ? "productWorkspace.stockCell.pinned" : "productWorkspace.stockCell.clickToPin")}</Text>
          <Link to={`${row.id}?tab=stock`} className="txt-compact-xsmall-plus text-ui-fg-interactive">{t("productWorkspace.stockCell.openTab")} →</Link>
        </div>
      </Popover.Content>
    </Popover>
  );
};
