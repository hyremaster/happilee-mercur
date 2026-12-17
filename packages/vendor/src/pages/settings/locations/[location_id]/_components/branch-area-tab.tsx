import { Badge, Button, Container, Heading, Input, Text, toast } from "@medusajs/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { NativeDeliveryZoneMap } from "../../../../onboard/_components/shared/native-delivery-zone-map";
import { useBranches, useCoverage, useUpdateBranch, type BranchUpdate } from "../../_lib/branch-api";
import {
  draftCoverage,
  haversineKm,
  isStockOnly,
  nearbyRequests,
  type Branch,
  type BranchArea,
} from "../../_lib/branch-logic";
import type { MapContext } from "../../_lib/map-overlays";
import { CoverageMap } from "../../_components/coverage-map";
import { SaveBar } from "../../_components/save-bar";

type Mode = "radius" | "pincodes" | "polygon";
const PRESETS = [3, 5, 8, 10];

const clean = (a: BranchArea): BranchArea => ({
  ...(a.id ? { id: a.id } : {}),
  area_name: a.area_name,
  area_type: a.area_type,
  is_active: a.is_active ?? true,
  center_lat: a.center_lat ?? null,
  center_lng: a.center_lng ?? null,
  radius_km: a.radius_km ?? null,
  polygon: a.polygon ?? null,
  postal_codes: a.postal_codes ?? null,
});

const isValid = (a: BranchArea) =>
  a.area_name.trim() !== "" &&
  (a.area_type === "radius"
    ? typeof a.center_lat === "number" && typeof a.center_lng === "number" && (a.radius_km ?? 0) > 0
    : a.area_type === "pincodes"
      ? (a.postal_codes?.length ?? 0) > 0
      : a.area_type === "polygon"
        ? (a.polygon?.coordinates?.[0]?.length ?? 0) >= 4
        : true);

/** Where one branch delivers: distance, pincode list or a drawn shape, with live coverage. */
export const BranchAreaTab = ({
  branch,
  include,
  onDirtyChange,
}: {
  branch: Branch;
  include: string | null;
  onDirtyChange: (dirty: boolean) => void;
}) => {
  const { t } = useTranslation();
  const { data: branches = [] } = useBranches();
  const { data: coverage } = useCoverage();
  const update = useUpdateBranch();
  const hasPin = branch.latitude !== null && branch.longitude !== null;

  const initial = useMemo(() => (branch.delivery_areas ?? []).map(clean), [branch.delivery_areas]);
  const [areas, setAreas] = useState<BranchArea[]>(initial);
  const [baseline, setBaseline] = useState<BranchArea[]>(initial);
  const [selected, setSelected] = useState(0);
  const [pinDraft, setPinDraft] = useState("");
  const [included, setIncluded] = useState<string | null>(null);
  const appliedInclude = useRef(false);

  useEffect(() => {
    setAreas(initial);
    setBaseline(initial);
  }, [initial]);

  const dirty = JSON.stringify(areas) !== JSON.stringify(baseline);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const area = areas[selected] ?? null;
  const setArea = (patch: Partial<BranchArea>) =>
    setAreas((list) => list.map((a, i) => (i === selected ? { ...a, ...patch } : a)));

  const newArea = (mode: Mode): BranchArea =>
    mode === "radius"
      ? {
          area_name: t("branches.area.defaultName", { name: branch.name, km: 5 }),
          area_type: "radius",
          is_active: true,
          center_lat: branch.latitude,
          center_lng: branch.longitude,
          radius_km: 5,
        }
      : { area_name: t("branches.area.pincodeName", { name: branch.name }), area_type: mode, is_active: true, postal_codes: [] };

  const coverPincode = (code: string): boolean => {
    const p = coverage?.pincodes.find((x) => x.postal_code === code);
    const current = areas[selected];
    if (current?.area_type === "radius" && p && typeof current.center_lat === "number" && typeof current.center_lng === "number") {
      const km = Math.ceil(haversineKm(current.center_lat, current.center_lng, p.latitude, p.longitude) * 10 + 1) / 10;
      if (km > (current.radius_km ?? 0)) setArea({ radius_km: km });
      return true;
    }
    if (current?.area_type === "pincodes") {
      if (!current.postal_codes?.includes(code)) setArea({ postal_codes: [...(current.postal_codes ?? []), code] });
      return true;
    }
    if (!current) {
      setAreas([{ ...newArea("pincodes"), postal_codes: [code] }]);
      setSelected(0);
      return true;
    }
    return false;
  };

  // A pincode handed over from Requested areas or the pincode check.
  useEffect(() => {
    if (!include || appliedInclude.current || (!coverage && areas[0]?.area_type === "radius")) return;
    appliedInclude.current = true;
    if (coverPincode(include)) setIncluded(include);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [include, coverage]);

  const covered = useMemo(
    () => draftCoverage(branch.id, areas, coverage?.pincodes ?? []),
    [branch.id, areas, coverage]
  );
  const shared = covered.filter((c) => c.others.length > 0).length;
  const nameOf = (id: string) => branches.find((b) => b.id === id)?.name ?? "";
  const nearby = nearbyRequests(branch, coverage?.pincodes ?? []).filter(
    (p) => !covered.some((c) => c.postal_code === p.postal_code)
  );

  const context = useMemo<MapContext>(() => {
    const coveredSet = new Set(covered.map((c) => c.postal_code));
    return {
      areas: [
        ...branches
          .filter((b) => b.id !== branch.id && b.is_active && !isStockOnly(b))
          .flatMap((b) => (b.delivery_areas ?? []).filter((a) => a.is_active !== false).map((a) => ({ area: a, tone: "muted" as const }))),
        ...areas.filter((a, i) => i !== selected || a.area_type === "pincodes").map((a) => ({ area: a, tone: "live" as const })),
      ],
      branches: branches
        .filter((b) => b.latitude !== null && b.longitude !== null)
        .map((b) => ({
          id: b.id,
          name: b.name ?? "",
          lat: b.latitude as number,
          lng: b.longitude as number,
          tone: b.id === branch.id ? ("selected" as const) : ("muted" as const),
        })),
      pincodes: (coverage?.pincodes ?? []).map((p) => ({
        code: p.postal_code,
        lat: p.latitude,
        lng: p.longitude,
        covered: coveredSet.has(p.postal_code),
        requested: p.requests > 0 && p.covered_by.length === 0,
      })),
    };
  }, [branches, branch.id, areas, selected, covered, coverage]);

  const save = () =>
    update.mutate(
      { id: branch.id, body: { delivery_areas: areas.map(clean) as NonNullable<BranchUpdate["delivery_areas"]> } },
      {
        onSuccess: () => {
          setBaseline(areas);
          setIncluded(null);
          toast.success(t("branches.area.saved"));
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );

  const mode = (area?.area_type ?? "radius") as Mode;
  const switchMode = (next: Mode) => {
    if (!area) {
      setAreas([newArea(next)]);
      setSelected(0);
      return;
    }
    setArea({
      ...newArea(next),
      id: area.id,
      area_name: area.area_name,
      ...(next === "radius" ? { radius_km: area.radius_km ?? 5 } : {}),
      ...(next === "pincodes" ? { postal_codes: area.postal_codes ?? covered.map((c) => c.postal_code) } : {}),
    });
  };

  const addPincodes = () => {
    const codes = pinDraft
      .split(/[\s,]+/)
      .map((c) => c.trim())
      .filter((c) => /^\d{1,6}\*?$/.test(c));
    if (!codes.length || !area) return;
    setArea({ postal_codes: [...new Set([...(area.postal_codes ?? []), ...codes])] });
    setPinDraft("");
  };

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <Container className="flex min-w-0 flex-col gap-4 px-6 py-4 lg:w-[400px] lg:flex-none" data-testid="branch-area-editor">
        <div>
          <Heading level="h2">{t("branches.area.title", { name: branch.name })}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.area.hint")}
          </Text>
        </div>

        {included && (
          <div className="border-ui-tag-blue-border bg-ui-tag-blue-bg rounded-lg border px-3 py-2">
            <Text size="small">{t("branches.area.included", { pin: included })}</Text>
          </div>
        )}

        {areas.length > 1 && (
          <fieldset className="flex flex-wrap gap-1.5">
            <legend className="sr-only">{t("branches.area.areasLabel")}</legend>
            {areas.map((a, i) => (
              <Button
                key={a.id ?? `new-${i}`}
                size="small"
                aria-pressed={i === selected}
                variant={i === selected ? "primary" : "secondary"}
                onClick={() => setSelected(i)}
              >
                {a.area_name || t("branches.area.unnamed")}
              </Button>
            ))}
          </fieldset>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{t("branches.area.typeLabel")}</legend>
          {(["radius", "pincodes", "polygon"] as Mode[]).map((m) => {
            const disabled = m !== "pincodes" && !hasPin;
            const on = !!area && mode === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={() => switchMode(m)}
                className={`rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  on ? "border-ui-fg-base bg-ui-bg-subtle" : "border-ui-border-base hover:bg-ui-bg-subtle"
                }`}
              >
                <Text size="small" weight="plus">
                  {t(`branches.area.modes.${m}.label`)}
                </Text>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t(`branches.area.modes.${m}.hint`)}
                </Text>
              </button>
            );
          })}
        </fieldset>

        {!hasPin && (
          <div className="border-ui-tag-orange-border bg-ui-tag-orange-bg rounded-lg border px-3 py-2">
            <Text size="small">{t("branches.area.noPin")}</Text>
          </div>
        )}

        {area && mode === "radius" && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="area-radius" className="txt-small-plus">
                {t("branches.area.distance")}
              </label>
              <Text size="small" weight="plus">
                {t("branches.fee.km", { km: area.radius_km ?? 0 })}
              </Text>
            </div>
            <input
              id="area-radius"
              type="range"
              min={1}
              max={20}
              step={0.5}
              value={area.radius_km ?? 5}
              onChange={(e) => setArea({ radius_km: Number(e.target.value) })}
              className="w-full accent-[var(--fg-interactive)]"
            />
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((km) => (
                <Button
                  key={km}
                  size="small"
                  variant={area.radius_km === km ? "primary" : "secondary"}
                  aria-pressed={area.radius_km === km}
                  onClick={() => setArea({ radius_km: km })}
                >
                  {t("branches.fee.km", { km })}
                </Button>
              ))}
            </div>
          </div>
        )}

        {area && mode === "pincodes" && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(area.postal_codes ?? []).map((code) => (
                <span key={code} className="bg-ui-bg-component txt-compact-small inline-flex items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1">
                  {code}
                  <button
                    type="button"
                    aria-label={t("branches.area.removePin", { pin: code })}
                    className="text-ui-fg-muted hover:text-ui-fg-base size-5 rounded-full"
                    onClick={() => setArea({ postal_codes: (area.postal_codes ?? []).filter((c) => c !== code) })}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addPincodes();
              }}
            >
              <Input
                size="small"
                placeholder={t("branches.area.addPinPlaceholder")}
                aria-label={t("branches.area.addPinPlaceholder")}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
              />
              <Button size="small" variant="secondary" type="submit">
                {t("branches.area.addPin")}
              </Button>
            </form>
          </div>
        )}

        {area && mode === "polygon" && (
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.area.polygonHint")}
          </Text>
        )}

        {area && (
          <div className="flex flex-col gap-1">
            <label htmlFor="area-name" className="txt-small-plus">
              {t("branches.area.name")}
            </label>
            <Input id="area-name" size="small" value={area.area_name} onChange={(e) => setArea({ area_name: e.target.value })} />
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {areas.length > 0 && (
            <Button
              size="small"
              variant="transparent"
              onClick={() => {
                setAreas((list) => list.filter((_, i) => i !== selected));
                setSelected(0);
              }}
            >
              {t("branches.area.removeArea")}
            </Button>
          )}
          <Button
            size="small"
            variant="secondary"
            onClick={() => {
              setAreas((list) => [...list, newArea(hasPin ? "radius" : "pincodes")]);
              setSelected(areas.length);
            }}
          >
            {areas.length ? t("branches.area.addAnother") : t("branches.area.addFirst")}
          </Button>
        </div>

        <div className="border-ui-border-base flex flex-col gap-2 border-t pt-3">
          <Text size="small" weight="plus">
            {t("branches.area.covers", { count: covered.length })}
          </Text>
          <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
            {covered.map((c) => (
              <span
                key={c.postal_code}
                title={c.others.length ? t("branches.area.alsoIn", { names: c.others.map(nameOf).join(", ") }) : undefined}
                className={`txt-compact-xsmall rounded-full px-2 py-0.5 ${
                  c.others.length ? "bg-ui-tag-orange-bg text-ui-tag-orange-text" : "bg-ui-tag-blue-bg text-ui-tag-blue-text"
                }`}
              >
                {c.postal_code}
              </span>
            ))}
          </div>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {shared ? t("branches.area.shared", { count: shared }) : t("branches.area.noShared")}
          </Text>
        </div>

        {nearby.slice(0, 3).map((p) => (
          <div key={p.postal_code} className="border-ui-tag-blue-border bg-ui-tag-blue-bg flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
            <Text size="small">
              {t("branches.area.nearbyRequest", { count: p.requests, pin: p.postal_code, km: p.distance_km })}
            </Text>
            <Button size="small" variant="secondary" onClick={() => coverPincode(p.postal_code) && setIncluded(p.postal_code)}>
              {t("branches.area.include")}
            </Button>
          </div>
        ))}
      </Container>

      <Container className="flex min-w-0 flex-1 flex-col gap-3 px-6 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Heading level="h2">{t("branches.map.title")}</Heading>
          <div className="flex flex-wrap items-center gap-3">
            <Badge size="2xsmall" color="blue">
              {t("branches.map.covered")}
            </Badge>
            <Badge size="2xsmall" color="grey">
              {t("branches.map.notCovered")}
            </Badge>
            <Badge size="2xsmall" color="orange">
              {t("branches.map.asked")}
            </Badge>
          </div>
        </div>
        {area && (mode === "radius" || mode === "polygon") && hasPin ? (
          <NativeDeliveryZoneMap
            key={`${selected}-${mode}`}
            mode={mode}
            centerLat={area.center_lat ?? (branch.latitude as number)}
            centerLng={area.center_lng ?? (branch.longitude as number)}
            radiusKm={area.radius_km ?? 5}
            polygon={area.polygon ?? null}
            onRadiusChange={(next) => setArea(next)}
            onPolygonChange={(polygon) => setArea({ polygon })}
            context={context}
            heightClassName="h-[460px]"
          />
        ) : (
          <CoverageMap context={context} className="h-[460px]" />
        )}
      </Container>

      <SaveBar
        dirty={dirty}
        saving={update.isPending}
        canSave={areas.every(isValid)}
        what={t("branches.area.what")}
        onSave={save}
        onDiscard={() => {
          setAreas(baseline);
          setSelected(0);
          setIncluded(null);
        }}
      />
    </div>
  );
};
