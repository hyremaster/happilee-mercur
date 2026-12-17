import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, Input, Popover, Text, toast } from "@medusajs/ui";
import type { ProductOverviewRow, VendorProductPricingResponse } from "@mercurjs/types";

import { fetchQuery } from "@lib/client";

import { money } from "../../_lib/readiness";
import { refreshProducts } from "../../_lib/workspace-api";

/** Change a one-size product's selling price from the list. */
export const QuickPrice = ({ row }: { row: ProductOverviewRow }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pricing, setPricing] = useState<VendorProductPricingResponse | null>(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async (next: boolean) => {
    setOpen(next);
    if (!next) return;
    const res = (await fetchQuery(`/vendor/products/${row.id}/pricing`, { method: "GET" })) as VendorProductPricingResponse;
    setPricing(res);
    const v = res.variants[0];
    setValue(String(v?.manual_offer_price ?? v?.effective_price ?? v?.mrp ?? ""));
  };

  const variant = pricing?.variants.length === 1 ? pricing.variants[0] : null;
  const amount = Number(value);
  const ceiling = variant ? (variant.synced_selling_price !== null ? variant.synced_selling_price : variant.mrp) : null;
  const error = !variant ? "" : !(amount > 0) ? t("productWorkspace.quickPrice.enter") : ceiling !== null && amount > ceiling ? t(variant.synced_selling_price !== null ? "productWorkspace.quickPrice.aboveSynced" : "productWorkspace.quickPrice.aboveMrp", { amount: money(ceiling, row.currency_code) }) : "";

  const save = async () => {
    if (!variant || error) return;
    setSaving(true);
    try {
      const offer = variant.mrp !== null && amount === variant.mrp ? null : amount;
      await fetchQuery(`/vendor/products/${row.id}/pricing`, { method: "POST", body: { variants: [{ variant_id: variant.variant_id, offer_price: offer }] } });
      await refreshProducts();
      toast.success(t("productWorkspace.quickPrice.saved", { amount: money(amount, row.currency_code) }));
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={(o) => void load(o)}>
      <Popover.Trigger asChild>
        <button type="button" className="txt-compact-xsmall text-ui-fg-interactive">{t("productWorkspace.quickPrice.trigger")}</button>
      </Popover.Trigger>
      <Popover.Content className="w-[240px] p-3" align="end">
        {!pricing ? (
          <Text size="small">{t("productWorkspace.loading")}</Text>
        ) : !variant ? (
          <div className="flex flex-col gap-y-2">
            <Text size="small">{t("productWorkspace.quickPrice.manySizes")}</Text>
            <Button size="small" variant="secondary" asChild>
              <Link to={`${row.id}?tab=price`}>{t("productWorkspace.quickPrice.openPrice")}</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-y-2">
            <Text size="small" weight="plus">{t("productWorkspace.quickPrice.label")}</Text>
            <Input size="small" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} aria-label={t("productWorkspace.quickPrice.label")} aria-invalid={!!error} />
            <Text size="xsmall" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
              {error || (variant.mrp !== null && amount < variant.mrp ? t("productWorkspace.quickPrice.offMrp", { pct: Math.round((1 - amount / variant.mrp) * 100), amount: money(variant.mrp, row.currency_code) }) : t("productWorkspace.quickPrice.sameAsMrp"))}
            </Text>
            <div className="flex justify-end gap-x-2">
              <Button size="small" variant="secondary" onClick={() => setOpen(false)}>{t("actions.cancel")}</Button>
              <Button size="small" onClick={() => void save()} isLoading={saving} disabled={!!error}>{t("actions.save")}</Button>
            </div>
          </div>
        )}
      </Popover.Content>
    </Popover>
  );
};
