import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { Badge, Button, Checkbox, Container, Heading, Input, Select, Switch, Text, toast } from "@medusajs/ui";
import type { ProductOverviewRow, ProductOverviewSort, ProductOverviewView } from "@mercurjs/types";

import { fetchQuery } from "@lib/client";

import { lowBranches, money, readinessOf, stockTone, trendPct } from "../../_lib/readiness";
import { useBrandOptions, useCategoryOptions, useProductBatch, useProductOverview, type OverviewParams } from "../../_lib/workspace-api";
import { MatchPhotosModal } from "./match-photos-modal";
import { ProductThumb } from "./product-thumb";
import { QuickPrice } from "./quick-price";
import { useReadinessText } from "./use-readiness-text";

const PAGE = 50;
const VIEWS: ProductOverviewView[] = ["all", "live", "not_live", "attention", "out_of_stock", "discounted"];
const SORTS: ProductOverviewSort[] = ["best", "low_stock", "ready", "name", "updated"];

const toneText = { red: "text-ui-fg-error", orange: "text-ui-tag-orange-text", green: "text-ui-tag-green-text", neutral: "text-ui-fg-base" } as const;
const toneBar = { red: "bg-ui-tag-red-icon", orange: "bg-ui-tag-orange-icon", green: "bg-ui-tag-green-icon" } as const;

export const ProductsWorkspace = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useState<OverviewParams>({ view: "all", q: "", brand_id: "", category_id: "", source: "", sort: "best", limit: PAGE, offset: 0 });
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<"table" | "grid">(() => (localStorage.getItem("products-layout") === "grid" ? "grid" : "table"));
  const [selected, setSelected] = useState<string[]>([]);
  const [matchOpen, setMatchOpen] = useState(false);
  const { data, isLoading, isError, error } = useProductOverview(params);
  const { data: categories = [] } = useCategoryOptions();
  const { data: brands = [] } = useBrandOptions();
  const batch = useProductBatch();
  const readinessText = useReadinessText();

  useEffect(() => {
    const id = setTimeout(() => setParams((p) => (p.q === search ? p : { ...p, q: search, offset: 0 })), 250);
    return () => clearTimeout(id);
  }, [search]);
  useEffect(() => localStorage.setItem("products-layout", layout), [layout]);

  if (isError) throw error;

  const set = (patch: Partial<OverviewParams>) => {
    setSelected([]);
    setParams((p) => ({ ...p, offset: 0, ...patch }));
  };
  const rows = data?.rows ?? [];
  const health = data?.health;
  const selectedRows = rows.filter((r) => selected.includes(r.id));
  const canPublish = selectedRows.filter((r) => !r.is_live && r.can_go_live);
  const blocked = selectedRows.filter((r) => !r.is_live && !r.can_go_live);
  const hasFilters = !!(params.q || params.brand_id || params.category_id || params.source || params.view !== "all");

  const runBatch = async (body: Parameters<typeof batch.mutateAsync>[0], done: (updated: number, skipped: number) => string) => {
    try {
      const res = await batch.mutateAsync(body);
      setSelected([]);
      toast.success(done(res.updated.length, res.skipped.length));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const publishReady = async () => {
    if (!health?.ready) return;
    const res = (await fetchQuery("/vendor/product-overview", { method: "GET", query: { view: "ready", limit: 200 } })) as { rows: ProductOverviewRow[] };
    const ids = res.rows.map((r) => r.id);
    await runBatch({ action: "publish", product_ids: ids }, (n) => t("productWorkspace.toast.published", { count: n }));
  };

  const healthCards: { key: string; view: ProductOverviewView; count: number; hint: string; dot: string; action?: { label: string; run: () => void } }[] = health
    ? [
        { key: "live", view: "live", count: health.live, hint: t("productWorkspace.health.liveHint", { pct: health.total ? Math.round((health.live / health.total) * 100) : 0 }), dot: "bg-ui-tag-green-icon" },
        { key: "notLive", view: "not_live", count: health.not_live, hint: t("productWorkspace.health.notLiveHint", { count: health.need_photo_not_live }), dot: "bg-ui-tag-neutral-icon" },
        {
          key: "ready", view: "ready", count: health.ready, hint: t("productWorkspace.health.readyHint"), dot: "bg-ui-tag-blue-icon",
          action: health.ready ? { label: t("productWorkspace.health.readyAction", { count: health.ready }), run: () => void publishReady() } : undefined,
        },
        {
          key: "needPhoto", view: "no_photo", count: health.need_photo, hint: t("productWorkspace.health.needPhotoHint"), dot: "bg-ui-tag-orange-icon",
          action: health.need_photo ? { label: t("productWorkspace.health.needPhotoAction"), run: () => navigate("fix?kind=photo") } : undefined,
        },
        { key: "out", view: "out_of_stock", count: health.out_of_stock, hint: t("productWorkspace.health.outHint", { count: health.out_of_stock_live }), dot: "bg-ui-tag-red-icon" },
      ]
    : [];

  const toggleLive = (r: ProductOverviewRow) =>
    runBatch({ action: r.is_live ? "unpublish" : "publish", product_ids: [r.id] }, (n) =>
      n ? t(r.is_live ? "productWorkspace.toast.offline" : "productWorkspace.toast.live", { title: r.title }) : t("productWorkspace.toast.notReady")
    );

  const allOnPage = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  return (
    <div className="flex flex-col gap-y-3" data-testid="products-workspace">
      <Container className="flex flex-col gap-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Heading>{t("products.domain")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {health ? t("productWorkspace.totalLine", { total: health.total, live: health.live }) : " "}
            </Text>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="small" variant="secondary" asChild>
              <Link to="attributes">{t("productWorkspace.attributesButton")}</Link>
            </Button>
            <Button size="small" variant="secondary" onClick={() => setMatchOpen(true)}>
              {t("productWorkspace.matchPhotos.button")}
            </Button>
            <Button size="small" variant="secondary" asChild>
              <Link to="/products?legacy=1">{t("productWorkspace.classicList")}</Link>
            </Button>
            <Button size="small" asChild>
              <Link to="create">{t("actions.create")}</Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {healthCards.map((h) => {
            const on = params.view === h.view;
            return (
              <div key={h.key} className={`flex flex-col gap-y-1 rounded-lg border px-3 py-2 ${on ? "border-ui-border-interactive bg-ui-bg-highlight" : "border-ui-border-base"}`}>
                <button type="button" aria-pressed={on} onClick={() => set({ view: on ? "all" : h.view })} className="text-left" data-testid={`products-health-${h.key}`}>
                  <span className="txt-small text-ui-fg-subtle flex items-center gap-x-1.5">
                    <span aria-hidden className={`size-2 rounded-full ${h.dot}`} />
                    {t(`productWorkspace.health.${h.key}`)}
                  </span>
                  <span className="txt-xlarge-plus block">{h.count}</span>
                  <span className="txt-compact-xsmall text-ui-fg-subtle">{h.hint}</span>
                </button>
                {h.action && (
                  <button type="button" onClick={h.action.run} disabled={batch.isPending} className="txt-compact-small-plus text-ui-fg-interactive self-start">
                    {h.action.label} →
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {!!health?.need_photo_not_live && params.view !== "no_photo" && (
          <div className="bg-ui-bg-highlight border-ui-border-interactive flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
            <Text size="small">
              <strong>{t("productWorkspace.fixBanner.title", { count: health.need_photo_not_live })}</strong>{" "}
              <span className="text-ui-fg-subtle">{t("productWorkspace.fixBanner.text")}</span>
            </Text>
            <Button size="small" onClick={() => navigate("fix?kind=photo")}>
              {t("productWorkspace.fixBanner.action")}
            </Button>
          </div>
        )}
      </Container>

      <Container className="divide-y p-0">
        <div role="tablist" aria-label={t("productWorkspace.viewsLabel")} className="flex flex-wrap gap-x-1 px-4">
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
                {t(`productWorkspace.views.${v}`)} <span className="text-ui-fg-muted">{health?.views[v] ?? ""}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <Input
            size="small"
            type="search"
            className="min-w-[220px] flex-1"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("productWorkspace.searchPlaceholder")}
            aria-label={t("productWorkspace.searchPlaceholder")}
          />
          <FilterSelect label={t("productWorkspace.filters.brand")} value={params.brand_id} onChange={(v) => set({ brand_id: v })} options={[{ value: "none", label: t("productWorkspace.filters.noBrand") }, ...(data?.brands ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
          <FilterSelect label={t("productWorkspace.filters.category")} value={params.category_id} onChange={(v) => set({ category_id: v })} options={[{ value: "none", label: t("productWorkspace.filters.noCategory") }, ...(data?.categories ?? []).map((c) => ({ value: c.id, label: c.name }))]} />
          {data?.has_sync && (
            <FilterSelect label={t("productWorkspace.filters.source")} value={params.source} onChange={(v) => set({ source: v as OverviewParams["source"] })} options={[{ value: "synced", label: t("productWorkspace.filters.synced") }, { value: "manual", label: t("productWorkspace.filters.manual") }]} />
          )}
          <Select size="small" value={params.sort} onValueChange={(v) => set({ sort: v as ProductOverviewSort })}>
            <Select.Trigger className="w-[180px]" aria-label={t("productWorkspace.sort.label")}>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {SORTS.map((s) => (
                <Select.Item key={s} value={s}>
                  {t(`productWorkspace.sort.${s}`)}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
          <fieldset aria-label={t("productWorkspace.layout.label")} className="m-0 min-w-0 border-0 p-0 border-ui-border-base flex overflow-hidden rounded-md border">
            {(["table", "grid"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={layout === l} onClick={() => setLayout(l)} className={`txt-compact-small px-3 py-1.5 ${layout === l ? "bg-ui-bg-subtle-pressed" : ""}`}>
                {t(`productWorkspace.layout.${l}`)}
              </button>
            ))}
          </fieldset>
          {hasFilters && (
            <Button size="small" variant="transparent" onClick={() => { setSearch(""); set({ q: "", brand_id: "", category_id: "", source: "", view: "all" }); }}>
              {t("productWorkspace.clearFilters")}
            </Button>
          )}
        </div>

        {selected.length > 0 && (
          <div className="bg-ui-bg-component flex flex-wrap items-center gap-2 px-4 py-2" data-testid="products-bulk-bar">
            <Text size="small" weight="plus">{t("productWorkspace.bulk.selected", { count: selected.length })}</Text>
            <Button size="small" disabled={!canPublish.length || batch.isPending} onClick={() => runBatch({ action: "publish", product_ids: canPublish.map((r) => r.id) }, (n, s) => t("productWorkspace.toast.publishedSkipped", { count: n, skipped: s + blocked.length }))}>
              {t("productWorkspace.bulk.publish", { count: canPublish.length })}
            </Button>
            <Button size="small" variant="secondary" disabled={batch.isPending} onClick={() => runBatch({ action: "unpublish", product_ids: selected }, (n) => t("productWorkspace.toast.offlineMany", { count: n }))}>
              {t("productWorkspace.bulk.unpublish")}
            </Button>
            <BulkSelect placeholder={t("productWorkspace.bulk.setCategory")} options={categories} onPick={(id) => runBatch({ action: "set_category", product_ids: selected, category_id: id }, (n) => t("productWorkspace.toast.categorySet", { count: n }))} />
            <BulkSelect placeholder={t("productWorkspace.bulk.setBrand")} options={brands} onPick={(id) => runBatch({ action: "set_brand", product_ids: selected, brand_id: id }, (n) => t("productWorkspace.toast.brandSet", { count: n }))} />
            {blocked.length > 0 && <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.bulk.blocked", { count: blocked.length })}</Text>}
            <Button size="small" variant="transparent" className="ml-auto" onClick={() => setSelected([])}>
              {t("productWorkspace.bulk.clear")}
            </Button>
          </div>
        )}

        {isLoading && !data ? (
          <div className="text-ui-fg-subtle txt-small px-4 py-10 text-center">{t("productWorkspace.loading")}</div>
        ) : rows.length === 0 ? (
          <div className="text-ui-fg-subtle txt-small px-4 py-10 text-center">{t("productWorkspace.empty")}</div>
        ) : layout === "table" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-separate border-spacing-0">
              <thead>
                <tr className="bg-ui-bg-subtle text-ui-fg-subtle txt-compact-small text-left">
                  <th scope="col" className="w-[4%] px-4 py-2 font-normal">
                    <Checkbox aria-label={t("productWorkspace.table.selectAll")} checked={allOnPage} onCheckedChange={() => setSelected(allOnPage ? [] : rows.map((r) => r.id))} />
                  </th>
                  <th scope="col" className="w-[28%] px-2 py-2 font-normal">{t("productWorkspace.table.product")}</th>
                  <th scope="col" className="w-[11%] px-2 py-2 font-normal">{t("productWorkspace.table.category")}</th>
                  <th scope="col" className="w-[11%] px-2 py-2 text-right font-normal">{t("productWorkspace.table.price")}</th>
                  <th scope="col" className="w-[16%] px-2 py-2 font-normal">{t("productWorkspace.table.stock")}</th>
                  <th scope="col" className="w-[8%] px-2 py-2 text-right font-normal">{t("productWorkspace.table.sold")}</th>
                  <th scope="col" className="w-[13%] px-2 py-2 font-normal">{t("productWorkspace.table.ready")}</th>
                  <th scope="col" className="w-[9%] px-4 py-2 font-normal">{t("productWorkspace.table.onStore")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const ready = readinessOf(r);
                  const low = lowBranches(r.stock);
                  const trend = trendPct(r.sold_30d, r.sold_prev_30d);
                  const locked = !r.is_live && !r.can_go_live;
                  return (
                    <tr key={r.id} className="hover:bg-ui-bg-base-hover align-top" data-testid={`product-row-${r.id}`}>
                      <td className="border-ui-border-base border-t px-4 py-3">
                        <Checkbox aria-label={t("productWorkspace.table.select", { title: r.title })} checked={selected.includes(r.id)} onCheckedChange={() => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))} />
                      </td>
                      <td className="border-ui-border-base border-t px-2 py-2.5">
                        <Link to={r.id} className="flex items-start gap-x-3">
                          <ProductThumb row={r} size="small" />
                          <span className="flex min-w-0 flex-col">
                            <Text size="small" weight="plus" className="truncate">{r.title}</Text>
                            <Text size="xsmall" className="text-ui-fg-subtle truncate">
                              {[r.brand?.name ?? t("productWorkspace.noBrand"), r.skus[0]].filter(Boolean).join(" · ")}
                            </Text>
                            <span className="mt-1 flex flex-wrap gap-1">
                              {data?.has_sync && <Badge size="2xsmall">{t(r.is_synced ? "productWorkspace.tags.synced" : "productWorkspace.tags.manual")}</Badge>}
                              {r.variant_count > 1 && <Badge size="2xsmall" color="purple">{t("productWorkspace.tags.sizes", { count: r.variant_count })}</Badge>}
                              {r.on_sale && <Badge size="2xsmall" color="blue">{t("productWorkspace.tags.onSale")}</Badge>}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className={`border-ui-border-base txt-small border-t px-2 py-3 ${r.categories.length ? "text-ui-fg-subtle" : "text-ui-fg-error"}`}>
                        {r.categories.map((c) => c.name).join(", ") || t("productWorkspace.noCategory")}
                      </td>
                      <td className="border-ui-border-base border-t px-2 py-2.5 text-right">
                        <Text size="small" weight="plus">{money(r.price, r.currency_code)}</Text>
                        {r.mrp !== null && (
                          <Text size="xsmall" className="text-ui-fg-subtle">
                            <span className={r.price !== null && r.price < r.mrp ? "line-through" : ""}>{t("productWorkspace.mrp", { amount: money(r.mrp, r.currency_code) })}</span>{" "}
                            {r.discount_pct > 0 && <span className="text-ui-tag-green-text">{t("productWorkspace.off", { pct: r.discount_pct })}</span>}
                          </Text>
                        )}
                        <QuickPrice row={r} />
                      </td>
                      <td className="border-ui-border-base border-t px-2 py-3">
                        <Text size="small" weight="plus" className={toneText[r.available_total === 0 ? "red" : low.length ? "orange" : "neutral"]}>
                          {r.available_total === 0 ? t("productWorkspace.stock.outEverywhere") : t("productWorkspace.stock.canSell", { count: r.available_total })}
                        </Text>
                        <span className="txt-compact-xsmall text-ui-fg-subtle flex flex-wrap gap-x-2">
                          {r.stock.map((s) => (
                            <span key={s.location_id} title={t("productWorkspace.stock.branchTitle", { name: s.name, count: s.available })}>
                              <span aria-hidden className={`mr-1 inline-block size-1.5 rounded-full ${s.available === 0 ? "bg-ui-tag-red-icon" : stockTone(s) === "orange" ? "bg-ui-tag-orange-icon" : "bg-ui-tag-green-icon"}`} />
                              {s.name.split(" ")[0]} {s.available}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className="border-ui-border-base border-t px-2 py-3 text-right">
                        <Text size="small" weight="plus">{r.sold_30d || "—"}</Text>
                        {trend !== null && <Text size="xsmall" className={trend >= 0 ? "text-ui-tag-green-text" : "text-ui-fg-error"}>{trend >= 0 ? "▲" : "▼"} {Math.abs(trend)}%</Text>}
                      </td>
                      <td className="border-ui-border-base border-t px-2 py-3">
                        <div aria-hidden className="bg-ui-bg-subtle h-1.5 w-[110px] overflow-hidden rounded-full">
                          <div className={`h-1.5 ${toneBar[ready.tone]}`} style={{ width: `${ready.pct}%` }} />
                        </div>
                        <Text size="xsmall" className={`mt-1 ${toneText[ready.tone]}`}>{readinessText(r)}</Text>
                      </td>
                      <td className="border-ui-border-base border-t px-4 py-2.5">
                        <div className="flex items-center gap-x-2">
                          <Switch
                            size="small"
                            checked={r.is_live}
                            disabled={locked || batch.isPending}
                            onCheckedChange={() => void toggleLive(r)}
                            aria-label={t("productWorkspace.table.liveSwitch", { title: r.title })}
                          />
                          <Text size="xsmall" className={r.is_live ? "text-ui-tag-green-text" : "text-ui-fg-subtle"}>{t(r.is_live ? "productWorkspace.live" : "productWorkspace.offStatus")}</Text>
                        </div>
                        {r.is_live && r.available_total === 0 && <Text size="xsmall" className="text-ui-fg-muted mt-1">{t("productWorkspace.showsOutOfStock")}</Text>}
                        {locked && <Text size="xsmall" className="text-ui-fg-muted mt-1">{t("productWorkspace.cantGoLive")}</Text>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4 xl:grid-cols-6">
            {rows.map((r) => {
              const ready = readinessOf(r);
              return (
                <Link key={r.id} to={r.id} className="border-ui-border-base hover:bg-ui-bg-base-hover flex flex-col overflow-hidden rounded-lg border">
                  <ProductThumb row={r} size="large" />
                  <span className="flex flex-col gap-y-0.5 p-2">
                    <Text size="small" weight="plus" className="truncate">{r.title}</Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">{money(r.price, r.currency_code)} · {t(r.is_live ? "productWorkspace.live" : "productWorkspace.offStatus")}</Text>
                    <Text size="xsmall" className={toneText[ready.tone]}>{readinessText(r)}</Text>
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        <div className="text-ui-fg-subtle txt-compact-small flex items-center justify-between gap-2 px-4 py-3">
          <span>{data ? t("productWorkspace.showing", { from: data.count ? params.offset + 1 : 0, to: Math.min(params.offset + PAGE, data.count), count: data.count }) : ""}</span>
          <span className="flex gap-2">
            <Button size="small" variant="secondary" disabled={params.offset === 0} onClick={() => setParams((p) => ({ ...p, offset: Math.max(p.offset - PAGE, 0) }))}>{t("productWorkspace.prevPage")}</Button>
            <Button size="small" variant="secondary" disabled={!data || params.offset + PAGE >= data.count} onClick={() => setParams((p) => ({ ...p, offset: p.offset + PAGE }))}>{t("productWorkspace.nextPage")}</Button>
          </span>
        </div>
      </Container>

      <MatchPhotosModal open={matchOpen} onClose={() => setMatchOpen(false)} />
      <Outlet />
    </div>
  );
};

const FilterSelect = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) => {
  const { t } = useTranslation();
  return (
    <Select size="small" value={value || "any"} onValueChange={(v) => onChange(v === "any" ? "" : v)}>
      <Select.Trigger className="w-[170px]" aria-label={label}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="any">{t("productWorkspace.filters.any", { label })}</Select.Item>
        {options.map((o) => (
          <Select.Item key={o.value} value={o.value}>{o.label}</Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const BulkSelect = ({ placeholder, options, onPick }: { placeholder: string; options: { id: string; name: string }[]; onPick: (id: string) => void }) => {
  const [value, setValue] = useState("");
  const sorted = useMemo(() => options, [options]);
  return (
    <Select size="small" value={value} onValueChange={(v) => { setValue(""); onPick(v); }}>
      <Select.Trigger className="w-[170px]" aria-label={placeholder}>
        <Select.Value placeholder={placeholder} />
      </Select.Trigger>
      <Select.Content>
        {sorted.map((o) => (
          <Select.Item key={o.id} value={o.id}>{o.name}</Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};
