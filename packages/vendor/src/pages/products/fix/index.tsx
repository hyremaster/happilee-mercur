import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Button, Checkbox, Container, Heading, Label, Select, Text, Textarea, toast } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ProductOverviewRow, ProductOverviewView, VendorProductOverviewResponse } from "@mercurjs/types";

import { SingleColumnPage } from "@components/layout/pages";
import { fetchQuery } from "@lib/client";

import { ProductThumb } from "../_components/workspace/product-thumb";
import { checksOf, money } from "../_lib/readiness";
import { addProductPhotos, refreshProducts, setProductBrand, updateProduct, useBrandOptions, useCategoryOptions, useProductOverview } from "../_lib/workspace-api";

type Kind = "photo" | "category" | "description";
const KINDS: { kind: Kind; view: ProductOverviewView }[] = [
  { kind: "photo", view: "no_photo" },
  { kind: "category", view: "no_category" },
  { kind: "description", view: "no_description" },
];

const loadQueue = async (view: ProductOverviewView): Promise<ProductOverviewRow[]> =>
  ((await fetchQuery("/vendor/product-overview", { method: "GET", query: { view, limit: 200, sort: "best" } })) as VendorProductOverviewResponse).rows;

export const Component = () => {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const kind = (KINDS.find((k) => k.kind === params.get("kind"))?.kind ?? "photo") as Kind;
  const view = KINDS.find((k) => k.kind === kind)!.view;
  const { data: counts } = useProductOverview({ view: "all", q: "", brand_id: "", category_id: "", source: "", sort: "best", limit: 1, offset: 0 });
  const { data: categories = [] } = useCategoryOptions();
  const { data: brands = [] } = useBrandOptions();

  // The queue is fixed when it opens, so saved products stay counted as done.
  const { data: queue = [], isLoading, refetch } = useQuery({ queryKey: ["product-fix-queue", view], queryFn: () => loadQueue(view), staleTime: Infinity });
  const [done, setDone] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [autoLive, setAutoLive] = useState(true);
  const todo = queue.filter((r) => !done.includes(r.id) && !skipped.includes(r.id));
  const current = todo[0] ?? null;

  const { data: detail } = useQuery({
    queryKey: ["product-fix-detail", current?.id],
    enabled: !!current,
    queryFn: async () => ((await fetchQuery(`/vendor/products/${current!.id}`, { method: "GET", query: { fields: "id,description,images.url" } })) as { product: { description: string | null; images?: { url: string }[] | null } }).product,
  });

  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFiles([]);
    setCategory(current?.categories[0]?.id ?? "");
    setBrand(current?.brand?.id ?? "");
  }, [current]);
  useEffect(() => setDescription(detail?.description ?? ""), [detail]);

  const preview = useMemo(() => (files[0] ? URL.createObjectURL(files[0]) : null), [files]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const switchKind = (k: Kind) => {
    setDone([]);
    setSkipped([]);
    setParams({ kind: k });
  };

  // What the product will have once this is saved, to say whether it can go live.
  const willMiss = current
    ? current.missing_required.filter((m) => !(m === "photo" && (files.length || current.image_count)) && !(m === "category" && category))
    : [];
  const willGoLive = !!current && autoLive && !current.is_live && willMiss.length === 0;

  const saveNext = async () => {
    if (!current) return;
    setSaving(true);
    try {
      if (files.length) await addProductPhotos(current.id, files, (detail?.images ?? []).map((i) => i.url));
      const body: Record<string, unknown> = {};
      if (category && category !== current.categories[0]?.id) body.categories = [{ id: category }];
      if (description.trim() !== (detail?.description ?? "").trim()) body.description = description.trim();
      if (Object.keys(body).length) await updateProduct(current.id, body);
      if (brand && brand !== current.brand?.id) await setProductBrand(current.id, brand);
      let live = false;
      if (autoLive && !current.is_live) {
        const out = (await fetchQuery("/vendor/product-batch", { method: "POST", body: { action: "publish", product_ids: [current.id] } })) as { updated: string[] };
        live = out.updated.length > 0;
      }
      await refreshProducts();
      toast.success(t(live ? "productWorkspace.fix.savedLive" : "productWorkspace.fix.saved", { title: current.title }));
      setDone((d) => [...d, current.id]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const total = queue.length;
  const position = Math.min(done.length + skipped.length + 1, total);

  return (
    <SingleColumnPage>
      <Container className="flex flex-col gap-y-3 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-x-3">
            <Link to="/products" className="txt-compact-small text-ui-fg-interactive">← {t("products.domain")}</Link>
            <Heading>{t("productWorkspace.fix.title")}</Heading>
          </div>
          <fieldset aria-label={t("productWorkspace.fix.kindsLabel")} className="m-0 min-w-0 border-0 p-0 flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <button
                key={k.kind}
                type="button"
                aria-pressed={k.kind === kind}
                onClick={() => switchKind(k.kind)}
                className={`txt-compact-small rounded-full border px-3 py-1 ${k.kind === kind ? "border-ui-border-interactive bg-ui-bg-highlight text-ui-fg-interactive" : "border-ui-border-base text-ui-fg-subtle"}`}
              >
                {t(`productWorkspace.fix.kinds.${k.kind}`)} · {counts?.health.views[k.view] ?? "…"}
              </button>
            ))}
          </fieldset>
        </div>
        {total > 0 && current && (
          <div className="flex items-center gap-x-3">
            <div aria-hidden className="bg-ui-bg-subtle h-1.5 flex-1 overflow-hidden rounded-full">
              <div className="bg-ui-fg-interactive h-1.5" style={{ width: `${Math.round(((position - 1) / total) * 100)}%` }} />
            </div>
            <Text size="small" className="text-ui-fg-subtle whitespace-nowrap">
              {t("productWorkspace.fix.progress", { position, total })}
              {skipped.length > 0 && ` · ${t("productWorkspace.fix.skipped", { count: skipped.length })}`}
            </Text>
          </div>
        )}
      </Container>

      {isLoading ? (
        <Container className="p-10 text-center"><Text size="small">{t("productWorkspace.loading")}</Text></Container>
      ) : !current ? (
        <Container className="flex flex-col items-center gap-y-2 p-10 text-center">
          <Heading level="h2">{t("productWorkspace.fix.emptyTitle")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {done.length || skipped.length ? t("productWorkspace.fix.emptyDone", { done: done.length, skipped: skipped.length }) : t("productWorkspace.fix.emptyNone")}
          </Text>
          <div className="flex gap-2">
            {skipped.length > 0 && <Button size="small" variant="secondary" onClick={() => setSkipped([])}>{t("productWorkspace.fix.reviewSkipped")}</Button>}
            <Button size="small" variant="secondary" onClick={() => { setDone([]); setSkipped([]); void refetch(); }}>{t("productWorkspace.fix.reload")}</Button>
            <Button size="small" asChild><Link to="/products">{t("productWorkspace.fix.back")}</Link></Button>
          </div>
        </Container>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Container className="flex flex-col gap-y-3 p-4">
            {preview ? <img src={preview} alt="" className="bg-ui-bg-subtle h-44 w-full rounded-lg object-cover" /> : <ProductThumb row={current} size="large" />}
            <div>
              <Heading level="h2">{current.title}</Heading>
              <Text size="small" className="text-ui-fg-subtle">{[current.brand?.name ?? t("productWorkspace.noBrand"), current.skus[0]].filter(Boolean).join(" · ")}</Text>
            </div>
            {current.is_synced && <Badge size="2xsmall" className="self-start">{t("productWorkspace.tags.synced")}</Badge>}
            <div>
              <Text size="small" weight="plus">{t("productWorkspace.fix.needs")}</Text>
              {checksOf(current).map((c) => (
                <Text key={c.key} size="small" className={`flex gap-x-2 ${c.ok ? "text-ui-tag-green-text" : c.required ? "text-ui-fg-error" : "text-ui-tag-orange-text"}`}>
                  <span aria-hidden>{c.ok ? "✓" : c.required ? "✕" : "○"}</span>
                  {t(`productWorkspace.checks.${c.key}`)}
                  <span className="text-ui-fg-muted">{t(c.required ? "productWorkspace.checks.needed" : "productWorkspace.checks.recommended")}</span>
                </Text>
              ))}
            </div>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {current.available_total ? t("productWorkspace.fix.stockLine", { count: current.available_total, price: money(current.price, current.currency_code) }) : t("productWorkspace.stock.outEverywhere")}
            </Text>
          </Container>

          <Container className="flex flex-col gap-y-4 p-4 lg:col-span-2">
            <div className="flex flex-col gap-y-2">
              <Text size="small" weight="plus">{t("productWorkspace.checks.photo")}</Text>
              {current.image_count > 0 && !files.length ? (
                <Text size="small" className="text-ui-tag-green-text">{t("productWorkspace.fix.hasPhoto", { count: current.image_count })}</Text>
              ) : null}
              <label className="border-ui-border-strong bg-ui-bg-subtle txt-small text-ui-fg-subtle flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-y-1 rounded-lg border border-dashed p-4 text-center">
                <span>{files.length ? t("productWorkspace.fix.photoChosen", { count: files.length }) : t("productWorkspace.fix.photoDrop")}</span>
                <span className="txt-compact-xsmall">{t("productWorkspace.photoRules")}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-y-1">
                <Label size="small" weight="plus">{t("productWorkspace.checks.category")}</Label>
                <Select size="small" value={category} onValueChange={setCategory}>
                  <Select.Trigger aria-invalid={!category}><Select.Value placeholder={t("productWorkspace.fix.chooseCategory")} /></Select.Trigger>
                  <Select.Content>{categories.map((c) => <Select.Item key={c.id} value={c.id}>{c.name}</Select.Item>)}</Select.Content>
                </Select>
              </div>
              <div className="flex flex-col gap-y-1">
                <Label size="small" weight="plus">{t("productWorkspace.checks.brand")}</Label>
                <Select size="small" value={brand} onValueChange={setBrand}>
                  <Select.Trigger><Select.Value placeholder={t("productWorkspace.fix.chooseBrand")} /></Select.Trigger>
                  <Select.Content>{brands.map((b) => <Select.Item key={b.id} value={b.id}>{b.name}</Select.Item>)}</Select.Content>
                </Select>
              </div>
            </div>
            <div className="flex flex-col gap-y-1">
              <Label size="small" weight="plus" htmlFor="fix-description">{t("productWorkspace.checks.description")}</Label>
              <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.descriptionHint")}</Text>
              <Textarea id="fix-description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
              <div className="flex flex-wrap justify-between gap-2">
                <button type="button" className="txt-compact-small text-ui-fg-interactive" onClick={() => setDescription(t("productWorkspace.fix.template", { title: current.title }))}>
                  {t("productWorkspace.fix.useTemplate")}
                </button>
                <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.descriptionCount", { count: description.trim().length })}</Text>
              </div>
            </div>
            <div className="flex items-start gap-x-2">
              <Checkbox id="fix-auto-live" checked={autoLive} onCheckedChange={(v) => setAutoLive(v === true)} />
              <Label htmlFor="fix-auto-live" size="small">{t("productWorkspace.fix.autoLive")}</Label>
            </div>
            {current.missing_required.includes("attributes") && (
              <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.fix.attributesNote")}</Text>
            )}
            <div className="border-ui-border-base flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <Link to={`/products/${current.id}`} className="txt-compact-small text-ui-fg-interactive">{t("productWorkspace.fix.openFull")}</Link>
              <span className="flex gap-2">
                <Button size="small" variant="secondary" onClick={() => setSkipped((s) => [...s, current.id])} disabled={saving}>{t("productWorkspace.fix.skip")}</Button>
                <Button size="small" onClick={() => void saveNext()} isLoading={saving}>{t(willGoLive ? "productWorkspace.fix.saveLiveNext" : "productWorkspace.fix.saveNext")}</Button>
              </span>
            </div>
          </Container>
        </div>
      )}
    </SingleColumnPage>
  );
};
