import { Button, Container, Heading, Input, Switch, Text, toast } from "@medusajs/ui";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useSaveChargeRule } from "../_lib/branch-api";
import { deliveryFee, type ChargeRule } from "../_lib/branch-logic";

type Draft = {
  is_active: boolean;
  base: string;
  freeAbove: string;
  within12h: string;
  tiers: Array<{ key: string; up_to_km: string; amount: string }>;
};

const toDraft = (rule: ChargeRule | null): Draft => ({
  is_active: rule?.is_active ?? true,
  base: String(rule?.base_amount ?? 0),
  freeAbove: rule?.free_above_subtotal === null || rule?.free_above_subtotal === undefined ? "" : String(rule.free_above_subtotal),
  within12h: rule?.slot_type_surcharge?.within_12h !== undefined ? String(rule.slot_type_surcharge.within_12h) : "",
  tiers: (rule?.distance_tiers ?? []).map((tier, i) => ({ key: `t${i}`, up_to_km: String(tier.up_to_km), amount: String(tier.amount) })),
});

const num = (v: string) => (v.trim() === "" ? null : Number(v));

const toRule = (d: Draft, previous: ChargeRule | null): ChargeRule => ({
  is_active: d.is_active,
  base_amount: num(d.base) ?? 0,
  free_above_subtotal: num(d.freeAbove),
  distance_tiers: d.tiers
    .filter((tier) => tier.up_to_km.trim() && tier.amount.trim())
    .map((tier) => ({ up_to_km: Number(tier.up_to_km), amount: Number(tier.amount) }))
    .sort((a, b) => a.up_to_km - b.up_to_km),
  slot_type_surcharge: {
    ...(previous?.slot_type_surcharge?.express !== undefined ? { express: previous.slot_type_surcharge.express } : {}),
    ...(num(d.within12h) !== null ? { within_12h: num(d.within12h) as number } : {}),
  },
});

const invalid = (d: Draft) =>
  [d.base, d.freeAbove, d.within12h, ...d.tiers.flatMap((x) => [x.up_to_km, x.amount])].some(
    (v) => v.trim() !== "" && !(Number(v) >= 0)
  );

const MoneyInput = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
  <span className="inline-flex items-center gap-1">
    ₹
    <Input
      size="small"
      inputMode="decimal"
      className="w-20"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </span>
);

const CARTS = [199, 350, 499, 799];
const DISTANCES = [2, 5, 9];

/** The store-wide delivery fee as plain sentences, with a "what a shopper pays" check. */
export const DeliveryFeeTab = ({ rule }: { rule: ChargeRule | null }) => {
  const { t } = useTranslation();
  const save = useSaveChargeRule();
  const [draft, setDraft] = useState<Draft>(() => toDraft(rule));
  const [baseline, setBaseline] = useState<Draft>(() => toDraft(rule));
  const [cart, setCart] = useState(350);
  const [distance, setDistance] = useState(2);
  const [fast, setFast] = useState(false);

  useEffect(() => {
    setDraft(toDraft(rule));
    setBaseline(toDraft(rule));
  }, [rule]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const preview = useMemo(() => toRule(draft, rule), [draft, rule]);
  const fee = deliveryFee(preview, { subtotal: cart, distance_km: distance, within12h: fast });
  const tiers = draft.tiers.length > 0;

  const why = !preview.is_active
    ? t("branches.fee.whyOff")
    : [
        fee.free ? t("branches.fee.whyFree", { amount: preview.free_above_subtotal }) : t("branches.fee.whyBase", { amount: preview.base_amount }),
        ...(!fee.free && tiers ? [t("branches.fee.whyTier", { km: distance })] : []),
        ...(fast && preview.slot_type_surcharge.within_12h ? [t("branches.fee.whyFast", { amount: preview.slot_type_surcharge.within_12h })] : []),
      ].join(" · ");

  const submit = () =>
    save.mutate(preview, {
      onSuccess: () => {
        setBaseline(draft);
        toast.success(t("branches.fee.saved"));
      },
      onError: (e: Error) => toast.error(e.message),
    });

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <Container className="flex min-w-0 flex-1 flex-col gap-4 px-6 py-4" data-testid="delivery-fee-editor">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Heading level="h2">{t("branches.fee.title")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("branches.fee.hint")}
            </Text>
          </div>
          <label className="flex items-center gap-2">
            <Text size="small">{t("branches.fee.charge")}</Text>
            <Switch checked={draft.is_active} onCheckedChange={(v) => set({ is_active: v })} />
          </label>
        </div>

        {draft.is_active ? (
          <>
            <div className="txt-small flex flex-wrap items-center gap-2">
              {t("branches.fee.sentenceBase1")}
              <MoneyInput label={t("branches.fee.baseLabel")} value={draft.base} onChange={(v) => set({ base: v })} />
              {t("branches.fee.sentenceBase2")}
              <MoneyInput label={t("branches.fee.freeLabel")} value={draft.freeAbove} onChange={(v) => set({ freeAbove: v })} />
              {t("branches.fee.sentenceBase3")}
            </div>
            <Text size="xsmall" className="text-ui-fg-subtle -mt-2">
              {t("branches.fee.freeHint")}
            </Text>
            <div className="txt-small flex flex-wrap items-center gap-2">
              {t("branches.fee.sentenceFast1")}
              <MoneyInput label={t("branches.fee.fastLabel")} value={draft.within12h} onChange={(v) => set({ within12h: v })} />
              {t("branches.fee.sentenceFast2")}
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2">
                <Switch
                  checked={tiers}
                  onCheckedChange={(v) =>
                    set({
                      tiers: v
                        ? [
                            { key: "t0", up_to_km: "5", amount: "0" },
                            { key: "t1", up_to_km: "10", amount: "20" },
                          ]
                        : [],
                    })
                  }
                />
                <Text size="small">{t("branches.fee.tiersToggle")}</Text>
              </label>
              {tiers && (
                <div className="border-ui-border-base flex flex-col gap-2 rounded-lg border px-4 py-3">
                  {draft.tiers.map((tier, i) => (
                    <div key={tier.key} className="txt-small flex flex-wrap items-center gap-2">
                      {t("branches.fee.tierUpTo")}
                      <Input
                        size="small"
                        inputMode="decimal"
                        className="w-16"
                        aria-label={t("branches.fee.tierKm")}
                        value={tier.up_to_km}
                        onChange={(e) =>
                          set({ tiers: draft.tiers.map((x, j) => (j === i ? { ...x, up_to_km: e.target.value } : x)) })
                        }
                      />
                      {t("branches.fee.tierKmExtra")}
                      <MoneyInput
                        label={t("branches.fee.tierAmount")}
                        value={tier.amount}
                        onChange={(v) => set({ tiers: draft.tiers.map((x, j) => (j === i ? { ...x, amount: v } : x)) })}
                      />
                      <Button
                        size="small"
                        variant="transparent"
                        onClick={() => set({ tiers: draft.tiers.filter((_, j) => j !== i) })}
                      >
                        {t("actions.remove")}
                      </Button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2">
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {t("branches.fee.tierBeyond")}
                    </Text>
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() =>
                        set({ tiers: [...draft.tiers, { key: `t${Date.now()}`, up_to_km: "", amount: "" }] })
                      }
                    >
                      {t("branches.fee.addTier")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.fee.off")}
          </Text>
        )}

        <div className="flex justify-end gap-2">
          {dirty && (
            <Button size="small" variant="secondary" onClick={() => setDraft(baseline)}>
              {t("branches.save.discard")}
            </Button>
          )}
          <Button size="small" disabled={!dirty || invalid(draft)} isLoading={save.isPending} onClick={submit}>
            {t("actions.save")}
          </Button>
        </div>
      </Container>

      <Container className="flex flex-col gap-3 px-6 py-4 lg:w-[340px] lg:flex-none" data-testid="delivery-fee-calculator">
        <Heading level="h2">{t("branches.fee.calcTitle")}</Heading>
        <div>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("branches.fee.calcCart")}
          </Text>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {CARTS.map((v) => (
              <Button key={v} size="small" variant={cart === v ? "primary" : "secondary"} aria-pressed={cart === v} onClick={() => setCart(v)}>
                ₹{v}
              </Button>
            ))}
          </div>
        </div>
        {tiers && (
          <div>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("branches.fee.calcDistance")}
            </Text>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {DISTANCES.map((v) => (
                <Button key={v} size="small" variant={distance === v ? "primary" : "secondary"} aria-pressed={distance === v} onClick={() => setDistance(v)}>
                  {t("branches.fee.km", { km: v })}
                </Button>
              ))}
            </div>
          </div>
        )}
        <label className="flex items-center gap-2">
          <Switch checked={fast} onCheckedChange={setFast} />
          <Text size="small">{t("branches.fee.calcFast")}</Text>
        </label>
        <div className="bg-ui-bg-subtle rounded-lg px-4 py-3">
          <Text size="xlarge" weight="plus">
            {fee.amount === 0 ? t("branches.fee.free") : `₹${fee.amount}`}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {why}
          </Text>
        </div>
      </Container>
    </div>
  );
};
