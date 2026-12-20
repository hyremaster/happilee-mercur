import { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Button, Container, DropdownMenu, Heading, IconButton, Text, toast } from "@medusajs/ui";
import { EllipsisHorizontal } from "@medusajs/icons";
import type { ProductOverviewRow } from "@mercurjs/types";

import { ProductThumb } from "../../../_components/workspace/product-thumb";
import { useReadinessText } from "../../../_components/workspace/use-readiness-text";
import { checksOf, lowBranches, money, readinessOf, shortBranchNames, trendPct, type CheckTab } from "../../../_lib/readiness";
import { useProductBatch, useProductOverviewDetail } from "../../../_lib/workspace-api";
import { useProductDetailContext } from "../../context";

export type WorkspaceTab = "overview" | CheckTab | "rules" | "more";
const TABS: WorkspaceTab[] = ["overview", "content", "price", "stock", "attributes", "rules", "more"];

type Props = {
  sections: Record<Exclude<WorkspaceTab, "overview" | "stock">, ReactNode> & { stockExtra?: ReactNode };
};

/** The product page: what it needs, what shoppers see, and each part of it in its own tab. */
export const ProductWorkspace = ({ sections }: Props) => {
  const { t } = useTranslation();
  const { product } = useProductDetailContext();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get("tab") as WorkspaceTab) ? params.get("tab") : "overview") as WorkspaceTab;
  const setTab = (next: WorkspaceTab) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", next); return n; }, { replace: true });
  const { data, isLoading } = useProductOverviewDetail(product.id as string);
  const row = data?.product;
  const batch = useProductBatch();
  const readinessText = useReadinessText();

  const toggleLive = async () => {
    if (!row) return;
    try {
      const res = await batch.mutateAsync({ action: row.is_live ? "unpublish" : "publish", product_ids: [row.id] });
      toast.success(res.updated.length ? t(row.is_live ? "productWorkspace.toast.offline" : "productWorkspace.toast.live", { title: row.title }) : t("productWorkspace.toast.notReady"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const checks = row ? checksOf(row) : [];
  const missingTabs = new Set(checks.filter((c) => !c.ok && c.required).map((c) => c.tab));
  const ready = row ? readinessOf(row) : null;
  const locked = !!row && !row.is_live && !row.can_go_live;

  return (
    <div className="flex flex-col gap-y-3" data-testid="product-workspace">
      <Container className="flex flex-col gap-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-x-4">
            {row ? <ProductThumb row={row} size="medium" /> : <span className="bg-ui-bg-subtle size-[72px] rounded-lg" />}
            <div className="min-w-0">
              <Heading>{product.title as string}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                {[row?.brand?.name ?? t("productWorkspace.noBrand"), row?.skus[0] ? t("productWorkspace.skuLine", { sku: row.skus[0] }) : null].filter(Boolean).join(" · ")}
              </Text>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {row && <Badge size="2xsmall" color={row.is_live ? "green" : "grey"}>{t(row.is_live ? "productWorkspace.onStore" : "productWorkspace.notOnStore")}</Badge>}
                {row?.is_synced && <Badge size="2xsmall">{t("productWorkspace.tags.synced")}</Badge>}
                {row && row.variant_count > 1 && <Badge size="2xsmall" color="purple">{t("productWorkspace.tags.sizes", { count: row.variant_count })}</Badge>}
                {row?.on_sale && <Badge size="2xsmall" color="blue">{t("productWorkspace.tags.onSale")}</Badge>}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <IconButton size="small" variant="transparent" aria-label={t("productWorkspace.moreActions")}><EllipsisHorizontal /></IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item asChild><Link to="edit">{t("actions.edit")}</Link></DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => setTab("more")}>{t("productWorkspace.tabs.more")}</DropdownMenu.Item>
                <DropdownMenu.Item asChild><Link to="?layout=classic">{t("productWorkspace.classicLayout")}</Link></DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
            <Button size="small" variant={row?.is_live ? "secondary" : "primary"} disabled={!row || locked} isLoading={batch.isPending} onClick={() => void toggleLive()} title={locked ? readinessText(row!) : undefined}>
              {t(row?.is_live ? "productWorkspace.takeOff" : "productWorkspace.putOn")}
            </Button>
          </div>
        </div>

        {row && ready && (
          <div
            className={`flex flex-col gap-y-2 rounded-lg border px-3 py-2.5 ${ready.tone === "red" ? "border-ui-tag-red-border bg-ui-tag-red-bg" : ready.tone === "orange" ? "border-ui-tag-orange-border bg-ui-tag-orange-bg" : "border-ui-tag-green-border bg-ui-tag-green-bg"}`}
            data-testid="product-readiness"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <Text size="small" weight="plus">{readinessText(row)}</Text>
              <Text size="small" className="text-ui-fg-subtle">{t("productWorkspace.doneOf", { done: ready.done, total: ready.total })}</Text>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {checks.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setTab(c.tab)}
                  className={`txt-compact-small bg-ui-bg-base inline-flex items-center gap-x-1.5 rounded-full border px-2.5 py-1 ${c.ok ? "text-ui-tag-green-text border-ui-tag-green-border" : c.required ? "text-ui-fg-error border-ui-tag-red-border" : "text-ui-tag-orange-text border-ui-tag-orange-border"}`}
                >
                  <span aria-hidden>{c.ok ? "✓" : c.required ? "✕" : "○"}</span>
                  {t(`productWorkspace.checks.${c.key}`)}
                  {!c.ok && <span className="text-ui-fg-muted">{t(c.required ? "productWorkspace.checks.needed" : "productWorkspace.checks.recommended")}</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </Container>

      <div role="tablist" aria-label={t("productWorkspace.tabsLabel")} className="border-ui-border-base flex flex-wrap gap-x-1 border-b">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`txt-compact-small border-b-2 px-3 py-2.5 ${tab === k ? "border-ui-fg-base font-medium" : "text-ui-fg-subtle border-transparent"}`}
          >
            {t(`productWorkspace.tabs.${k}`)}
            {missingTabs.has(k as CheckTab) && <span className="text-ui-fg-error"> •</span>}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-y-3">
          {tab === "overview" && (isLoading || !row ? <Container className="p-6"><Text size="small">{loadingText(t)}</Text></Container> : <OverviewCards row={row} onTab={setTab} />)}
          {tab === "stock" && row && (
            <>
              <BranchStock row={row} />
              {sections.stockExtra}
            </>
          )}
          {tab === "attributes" && row && row.missing_attributes.length > 0 && (
            <Container className="border-ui-tag-red-border flex flex-col gap-y-1 p-4">
              <Text size="small" weight="plus" className="text-ui-fg-error">{t("productWorkspace.attributesMissing", { count: row.missing_attributes.length })}</Text>
              <Text size="small" className="text-ui-fg-subtle">{row.missing_attributes.map((a) => a.name).join(", ")}</Text>
              <Button size="small" variant="secondary" className="self-start" asChild><Link to="attributes/add">{t("productWorkspace.addAttributeValues")}</Link></Button>
            </Container>
          )}
          {tab !== "overview" && tab !== "stock" && sections[tab]}
        </div>
        {row && <ShopperPreview row={row} description={(product.description as string | null) ?? ""} />}
      </div>
    </div>
  );
};

const loadingText = (t: (k: string) => string) => t("productWorkspace.loading");

const OverviewCards = ({ row, onTab }: { row: ProductOverviewRow; onTab: (t: WorkspaceTab) => void }) => {
  const { t } = useTranslation();
  const short = shortBranchNames(row.stock.map((s) => s.name));
  const low = lowBranches(row.stock.map((s, i) => ({ ...s, name: short[i]! })));
  const trend = trendPct(row.sold_30d, row.sold_prev_30d);
  const Card = ({ title, tab, children }: { title: string; tab?: WorkspaceTab; children: ReactNode }) => (
    <Container className="flex flex-col gap-y-1 p-4">
      <div className="flex justify-between">
        <Text size="small" weight="plus">{title}</Text>
        {tab && <button type="button" className="txt-compact-small text-ui-fg-interactive" onClick={() => onTab(tab)}>{t("actions.edit")}</button>}
      </div>
      {children}
    </Container>
  );
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
      <Card title={t("productWorkspace.overview.price")} tab="price">
        <Text className="txt-xlarge-plus">{money(row.price, row.currency_code)} {row.discount_pct > 0 && <span className="txt-small text-ui-tag-green-text">{t("productWorkspace.off", { pct: row.discount_pct })}</span>}</Text>
        <Text size="small" className="text-ui-fg-subtle">{row.mrp !== null ? t("productWorkspace.mrp", { amount: money(row.mrp, row.currency_code) }) : t("productWorkspace.overview.noMrp")}{row.on_sale ? ` · ${t("productWorkspace.tags.onSale")}` : ""}</Text>
      </Card>
      <Card title={t("productWorkspace.overview.stock")} tab="stock">
        <Text className={`txt-xlarge-plus ${row.available_total === 0 ? "text-ui-fg-error" : low.length ? "text-ui-tag-orange-text" : ""}`}>{row.available_total}</Text>
        <Text size="small" className="text-ui-fg-subtle">{row.available_total === 0 ? t("productWorkspace.stock.outEverywhere") : low.length ? t("productWorkspace.stock.canSellLow", { names: low.join(", ") }) : t("productWorkspace.stock.canSellShort")}</Text>
        {row.stock.map((s, i) => (
          <div key={s.location_id} className="txt-small flex justify-between">
            <span className="text-ui-fg-subtle">{short[i]}</span>
            <span className={s.available === 0 ? "text-ui-fg-error" : s.available <= 3 ? "text-ui-tag-orange-text" : ""}>{s.available}</span>
          </div>
        ))}
      </Card>
      <Card title={t("productWorkspace.overview.last30")}>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Text className="txt-large-plus">{row.sold_30d}</Text>
            <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.overview.unitsSold")} {trend !== null && <span className={trend >= 0 ? "text-ui-tag-green-text" : "text-ui-fg-error"}>{trend >= 0 ? "▲" : "▼"} {Math.abs(trend)}%</span>}</Text>
          </div>
          <div>
            <Text className="txt-large-plus">{money(row.revenue_30d, row.currency_code)}</Text>
            <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.overview.sales")}</Text>
          </div>
        </div>
      </Card>
      <Card title={t("productWorkspace.overview.listed")} tab="content">
        <div className="txt-small grid grid-cols-[90px_1fr] gap-x-2 gap-y-1">
          <span className="text-ui-fg-subtle">{t("productWorkspace.checks.category")}</span>
          <span className={row.categories.length ? "" : "text-ui-fg-error"}>{row.categories.map((c) => c.name).join(", ") || t("productWorkspace.notSet")}</span>
          <span className="text-ui-fg-subtle">{t("productWorkspace.checks.brand")}</span>
          <span className={row.brand ? "" : "text-ui-tag-orange-text"}>{row.brand?.name ?? t("productWorkspace.noBrand")}</span>
          <span className="text-ui-fg-subtle">{t("productWorkspace.overview.photos")}</span>
          <span className={row.image_count ? "" : "text-ui-fg-error"}>{row.image_count}</span>
        </div>
      </Card>
    </div>
  );
};

const BranchStock = ({ row }: { row: ProductOverviewRow }) => {
  const { t } = useTranslation();
  const short = shortBranchNames(row.stock.map((s) => s.name));
  return (
    <Container className="flex flex-col gap-y-3 p-0">
      <div className="px-6 pt-4">
        <Heading level="h2">{t("productWorkspace.stockTab.title")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">{t(row.is_synced ? "productWorkspace.stockTab.syncedNote" : "productWorkspace.stockTab.manualNote")}</Text>
      </div>
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr className="bg-ui-bg-subtle text-ui-fg-subtle txt-compact-small text-left">
            <th scope="col" className="w-[34%] px-6 py-2 font-normal">{t("productWorkspace.stockTab.branch")}</th>
            <th scope="col" className="w-[22%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockTab.shelf")}</th>
            <th scope="col" className="w-[22%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockTab.held")}</th>
            <th scope="col" className="w-[22%] px-6 py-2 text-right font-normal">{t("productWorkspace.stockTab.canSell")}</th>
          </tr>
        </thead>
        <tbody>
          {row.stock.map((s, i) => (
            <tr key={s.location_id}>
              <th scope="row" className="border-ui-border-base txt-small border-t px-6 py-2.5 text-left font-normal">{short[i]}</th>
              <td className="border-ui-border-base txt-small border-t px-2 py-2.5 text-right">{s.stocked}</td>
              <td className="border-ui-border-base txt-small text-ui-fg-subtle border-t px-2 py-2.5 text-right">{s.reserved}</td>
              <td className={`border-ui-border-base txt-small-plus border-t px-6 py-2.5 text-right ${s.available === 0 ? "text-ui-fg-error" : s.available <= 3 ? "text-ui-tag-orange-text" : ""}`}>{s.available}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="px-6 pb-4">
        <Button size="small" variant="secondary" asChild><Link to="/inventory">{t("productWorkspace.stockTab.openInventory")}</Link></Button>
      </div>
    </Container>
  );
};

const ShopperPreview = ({ row, description }: { row: ProductOverviewRow; description: string }) => {
  const { t } = useTranslation();
  const stockMsg = !row.is_live ? t("productWorkspace.preview.notVisible") : row.available_total === 0 ? t("productWorkspace.preview.out") : row.available_total <= 5 ? t("productWorkspace.preview.few", { count: row.available_total }) : t("productWorkspace.preview.inStock");
  return (
    <aside aria-label={t("productWorkspace.preview.title")} className="xl:sticky xl:top-3">
      <Container className="flex flex-col gap-y-3 p-4">
        <div className="flex justify-between">
          <Text size="small" weight="plus">{t("productWorkspace.preview.title")}</Text>
          <Text size="xsmall" className={row.is_live ? "text-ui-tag-green-text" : "text-ui-fg-subtle"}>{t(row.is_live ? "productWorkspace.live" : "productWorkspace.preview.previewOnly")}</Text>
        </div>
        <div className={`border-ui-border-base overflow-hidden rounded-lg border ${row.is_live ? "" : "opacity-60"}`}>
          <ProductThumb row={row} size="large" />
          <div className="flex flex-col gap-y-1 p-3">
            {row.brand && <Text size="xsmall" className="text-ui-fg-subtle uppercase tracking-wide">{row.brand.name}</Text>}
            <Text size="small" weight="plus">{row.title}</Text>
            <Text size="small">
              <strong>{money(row.price, row.currency_code)}</strong>{" "}
              {row.mrp !== null && row.price !== null && row.price < row.mrp && (
                <>
                  <span className="text-ui-fg-muted txt-compact-xsmall line-through">{money(row.mrp, row.currency_code)}</span>{" "}
                  <span className="text-ui-tag-green-text txt-compact-xsmall">{t("productWorkspace.off", { pct: row.discount_pct })}</span>
                </>
              )}
            </Text>
            <Text size="xsmall" className={!row.is_live || row.available_total === 0 ? "text-ui-fg-error" : row.available_total <= 5 ? "text-ui-tag-orange-text" : "text-ui-tag-green-text"}>{stockMsg}</Text>
            <span className={`txt-compact-small-plus mt-1 rounded-md py-1.5 text-center text-white ${!row.is_live ? "bg-ui-fg-disabled" : row.available_total === 0 ? "bg-ui-fg-subtle" : "bg-ui-fg-interactive"}`}>
              {t(!row.is_live ? "productWorkspace.notOnStore" : row.available_total === 0 ? "productWorkspace.preview.notify" : "productWorkspace.preview.add")}
            </span>
            {description && <Text size="xsmall" className="text-ui-fg-subtle line-clamp-3">{description}</Text>}
          </div>
        </div>
      </Container>
    </aside>
  );
};
