import { Button, Checkbox, Container, Heading, Input, Label, Switch, Text, toast, usePrompt } from "@medusajs/ui";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useDeleteBranch, useUpdateBranch } from "../../_lib/branch-api";
import type { Branch } from "../../_lib/branch-logic";
import { SaveBar } from "../../_components/save-bar";
import { BranchPinMap } from "./branch-pin-map";

type Draft = {
  name: string;
  address_1: string;
  city: string;
  province: string;
  postal_code: string;
  phone: string;
  latitude: number | null;
  longitude: number | null;
  delivery: boolean;
  pickup: boolean;
  online: boolean;
  active: boolean;
};

const toDraft = (b: Branch): Draft => ({
  name: b.name ?? "",
  address_1: b.address?.address_1 ?? "",
  city: b.address?.city ?? "",
  province: b.address?.province ?? "",
  postal_code: b.address?.postal_code ?? "",
  phone: b.address?.phone ?? "",
  latitude: b.latitude,
  longitude: b.longitude,
  delivery: !b.fulfillment_methods?.length || b.fulfillment_methods.includes("delivery"),
  pickup: !!b.fulfillment_methods?.includes("pickup"),
  online: b.is_online_enabled !== false,
  active: b.is_active,
});

/** Name, address and pin, how shoppers get orders, and removing the branch. */
export const BranchDetailsTab = ({
  branch,
  onDirtyChange,
  onPause,
}: {
  branch: Branch;
  onDirtyChange: (dirty: boolean) => void;
  onPause: () => void;
}) => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const navigate = useNavigate();
  const update = useUpdateBranch();
  const remove = useDeleteBranch();
  const initial = useMemo(() => toDraft(branch), [branch]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [baseline, setBaseline] = useState<Draft>(initial);

  useEffect(() => {
    setDraft(initial);
    setBaseline(initial);
  }, [initial]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const valid = draft.name.trim() !== "" && (draft.delivery || draft.pickup || !draft.online);

  const save = () => {
    const methods = [...(draft.delivery ? ["delivery"] : []), ...(draft.pickup ? ["pickup"] : [])];
    const methodsChanged = draft.delivery !== baseline.delivery || draft.pickup !== baseline.pickup;
    update.mutate(
      {
        id: branch.id,
        body: {
          name: draft.name.trim(),
          address: {
            address_1: draft.address_1.trim() || null,
            city: draft.city.trim() || null,
            province: draft.province.trim() || null,
            postal_code: draft.postal_code.trim() || null,
            phone: draft.phone.trim() || null,
            country_code: branch.address?.country_code ?? "in",
          },
          latitude: draft.latitude,
          longitude: draft.longitude,
          is_online_enabled: draft.online,
          is_active: draft.active,
          ...(methodsChanged ? { fulfillment_methods: methods } : {}),
        },
      },
      {
        onSuccess: () => {
          setBaseline(draft);
          toast.success(t("branches.details.saved"));
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );
  };

  const handleDelete = async () => {
    const ok = await prompt({
      title: t("branches.details.removeTitle", { name: branch.name }),
      description: t("branches.details.removeBody"),
      verificationText: branch.name ?? "",
      verificationInstruction: t("general.typeToConfirm"),
      confirmText: t("branches.details.remove"),
      cancelText: t("actions.cancel"),
    });
    if (!ok) return;
    remove.mutate(branch.id, {
      onSuccess: () => {
        toast.success(t("branches.details.removed", { name: branch.name }));
        navigate("/settings/locations", { replace: true });
      },
      onError: (e: Error) => toast.error(e.message),
    });
  };

  const field = (key: "name" | "address_1" | "city" | "province" | "postal_code" | "phone", label: string, extra?: { inputMode?: "numeric" | "tel" }) => (
    <div className="flex flex-col gap-1">
      <Label size="small" htmlFor={`branch-${key}`}>
        {label}
      </Label>
      <Input id={`branch-${key}`} size="small" inputMode={extra?.inputMode} value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <Container className="flex flex-col gap-4 px-6 py-4" data-testid="branch-details">
          <Heading level="h2">{t("branches.details.title")}</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field("name", t("branches.details.name"))}
            {field("phone", t("branches.details.phone"), { inputMode: "tel" })}
          </div>
          {field("address_1", t("branches.details.address"))}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {field("city", t("branches.details.city"))}
            {field("province", t("branches.details.state"))}
            {field("postal_code", t("branches.details.pincode"), { inputMode: "numeric" })}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Text size="small" weight="plus">
                {t("branches.details.pin")}
              </Text>
              <Text size="xsmall" className={draft.latitude === null ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
                {draft.latitude === null ? t("branches.details.pinMissing") : t("branches.details.pinHint")}
              </Text>
            </div>
            <BranchPinMap lat={draft.latitude} lng={draft.longitude} onChange={(p) => set(p)} />
          </div>
        </Container>

        <Container className="flex flex-col gap-3 px-6 py-4" data-testid="branch-order-methods">
          <Heading level="h2">{t("branches.details.methodsTitle")}</Heading>
          <div className="flex items-start gap-3">
            <Checkbox id="branch-opt-1" checked={draft.delivery} onCheckedChange={(v) => set({ delivery: v === true })} className="mt-0.5" />
            <div>
              <Label htmlFor="branch-opt-1" size="small" weight="plus">{t("branches.details.delivery")}</Label>
              <Text size="xsmall" className="text-ui-fg-subtle">{t("branches.details.deliveryHint")}</Text>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Checkbox id="branch-opt-2" checked={draft.pickup} onCheckedChange={(v) => set({ pickup: v === true })} className="mt-0.5" />
            <div>
              <Label htmlFor="branch-opt-2" size="small" weight="plus">{t("branches.details.pickup")}</Label>
              <Text size="xsmall" className="text-ui-fg-subtle">{t("branches.details.pickupHint")}</Text>
            </div>
          </div>
          <div className="border-ui-border-base flex items-start gap-3 border-t pt-3">
            <Switch id="branch-opt-3" checked={draft.online} onCheckedChange={(v) => set({ online: v })} className="mt-0.5" />
            <div>
              <Label htmlFor="branch-opt-3" size="small" weight="plus">{t("branches.details.online")}</Label>
              <Text size="xsmall" className="text-ui-fg-subtle">{t("branches.details.onlineHint")}</Text>
            </div>
          </div>
          {!valid && draft.name.trim() !== "" && (
            <Text size="xsmall" className="text-ui-fg-error">
              {t("branches.details.needMethod")}
            </Text>
          )}
        </Container>
      </div>

      <Container className="flex flex-col gap-3 px-6 py-4 lg:w-[340px] lg:flex-none" data-testid="branch-danger">
        <Heading level="h2">{t("branches.details.dangerTitle")}</Heading>
        <div className="flex items-start gap-3">
          <Switch id="branch-opt-4" checked={draft.active} onCheckedChange={(v) => set({ active: v })} className="mt-0.5" />
          <div>
            <Label htmlFor="branch-opt-4" size="small" weight="plus">{t("branches.details.active")}</Label>
            <Text size="xsmall" className="text-ui-fg-subtle">{t("branches.details.activeHint")}</Text>
          </div>
        </div>
        <div className="border-ui-border-base flex flex-col gap-2 border-t pt-3">
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.details.removeHint")}
          </Text>
          <div className="flex flex-wrap gap-2">
            {branch.is_active && branch.is_online_enabled !== false && !branch.orders_paused && (
              <Button size="small" variant="secondary" onClick={onPause}>
                {t("branches.details.pauseInstead")}
              </Button>
            )}
            <Button size="small" variant="danger" isLoading={remove.isPending} onClick={() => void handleDelete()}>
              {t("branches.details.remove")}
            </Button>
          </div>
        </div>
      </Container>

      <SaveBar
        dirty={dirty}
        saving={update.isPending}
        canSave={valid}
        what={t("branches.details.what")}
        onSave={save}
        onDiscard={() => setDraft(baseline)}
      />
    </div>
  );
};
