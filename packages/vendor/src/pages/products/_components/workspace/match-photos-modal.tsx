import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, Drawer, Label, Text, toast } from "@medusajs/ui";
import type { ProductOverviewRow, VendorProductOverviewResponse } from "@mercurjs/types";

import { fetchQuery } from "@lib/client";

import { matchPhotoFiles } from "../../_lib/readiness";
import { addProductPhotos, refreshProducts } from "../../_lib/workspace-api";

type Match = ReturnType<typeof matchPhotoFiles<File>>[number];

const loadAllRows = async (): Promise<ProductOverviewRow[]> => {
  const out: ProductOverviewRow[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = (await fetchQuery("/vendor/product-overview", { method: "GET", query: { limit: 200, offset, sort: "name" } })) as VendorProductOverviewResponse;
    out.push(...page.rows);
    if (out.length >= page.count || !page.rows.length) return out;
  }
};

/** Add photos to many products at once, matching each file's name to a SKU. */
export const MatchPhotosModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { t } = useTranslation();
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [goLive, setGoLive] = useState(true);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setMatches(null);
    onClose();
  };

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      setMatches(matchPhotoFiles(Array.from(list), await loadAllRows()));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const matched = (matches ?? []).filter((m) => m.product);
  const productIds = [...new Set(matched.map((m) => m.product!.id))];

  const apply = async () => {
    setBusy(true);
    try {
      for (const id of productIds) {
        const res = (await fetchQuery(`/vendor/products/${id}`, { method: "GET", query: { fields: "id,images.url" } })) as { product: { images?: { url: string }[] | null } };
        const existing = (res.product.images ?? []).map((i) => i.url);
        await addProductPhotos(id, matched.filter((m) => m.product!.id === id).map((m) => m.file), existing);
      }
      let live = 0;
      if (goLive) {
        const out = (await fetchQuery("/vendor/product-batch", { method: "POST", body: { action: "publish", product_ids: productIds } })) as { updated: string[] };
        live = out.updated.length;
      }
      await refreshProducts();
      toast.success(t("productWorkspace.matchPhotos.done", { files: matched.length, count: productIds.length, live }));
      close();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={(o) => !o && close()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{t("productWorkspace.matchPhotos.title")}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          <Text size="small" className="text-ui-fg-subtle">{t("productWorkspace.matchPhotos.hint")}</Text>
          {!matches ? (
            <label className="border-ui-border-strong bg-ui-bg-subtle txt-small text-ui-fg-subtle flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-y-1 rounded-lg border border-dashed p-4 text-center">
              <span>{busy ? t("productWorkspace.loading") : t("productWorkspace.matchPhotos.choose")}</span>
              <span className="txt-compact-xsmall">{t("productWorkspace.photoRules")}</span>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void pick(e.target.files)} />
            </label>
          ) : (
            <>
              <div className="border-ui-border-base divide-y rounded-lg border">
                {matches.map((m, i) => (
                  <div key={`${m.file.name}-${i}`} className="txt-compact-small flex items-center justify-between gap-x-2 px-3 py-2">
                    <code className="truncate">{m.file.name}</code>
                    <span className={m.product ? "text-ui-tag-green-text" : "text-ui-fg-error"}>{m.product ? `→ ${m.product.title}` : t("productWorkspace.matchPhotos.noMatch")}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-start gap-x-2">
                <Checkbox id="match-go-live" checked={goLive} onCheckedChange={(v) => setGoLive(v === true)} />
                <Label htmlFor="match-go-live" size="small">{t("productWorkspace.matchPhotos.goLive")}</Label>
              </div>
            </>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Button size="small" variant="secondary" onClick={close}>{t("actions.cancel")}</Button>
          {matches && (
            <Button size="small" onClick={() => void apply()} isLoading={busy} disabled={!matched.length}>
              {t("productWorkspace.matchPhotos.apply", { count: productIds.length })}
            </Button>
          )}
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
};
