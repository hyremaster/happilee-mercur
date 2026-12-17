import { Button, Container, Heading, Input, Text } from "@medusajs/ui";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCheckPincode, type Coverage } from "../_lib/branch-api";
import { activeAreas, isStockOnly, type Branch } from "../_lib/branch-logic";
import type { MapContext } from "../_lib/map-overlays";
import { CoverageMap } from "./coverage-map";

/** Builds the map picture of every branch's area, pin and nearby pincodes. */
export function coverageContext(
  branches: Branch[],
  coverage: Coverage | undefined,
  selectedId?: string
): MapContext {
  const live = (b: Branch) => b.is_active && !isStockOnly(b) && !b.orders_paused;
  return {
    areas: branches
      .filter((b) => b.is_active && !isStockOnly(b))
      .flatMap((b) => activeAreas(b).map((area) => ({ area, tone: live(b) ? ("live" as const) : ("muted" as const) }))),
    branches: branches
      .filter((b) => b.latitude !== null && b.longitude !== null)
      .map((b) => ({
        id: b.id,
        name: b.name ?? "",
        lat: b.latitude as number,
        lng: b.longitude as number,
        tone: b.id === selectedId ? ("selected" as const) : live(b) ? ("live" as const) : ("muted" as const),
      })),
    pincodes: (coverage?.pincodes ?? []).map((p) => ({
      code: p.postal_code,
      lat: p.latitude,
      lng: p.longitude,
      covered: p.covered_by.length > 0,
      requested: p.requests > 0,
    })),
  };
}

export const CoverageTab = ({
  branches,
  coverage,
  onOpen,
}: {
  branches: Branch[];
  coverage: Coverage | undefined;
  onOpen: (id: string, tab?: string, include?: string) => void;
}) => {
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const check = useCheckPincode();
  const result = check.data;
  const asked = coverage?.pincodes.find((p) => p.postal_code === check.variables)?.requests ?? 0;

  const context = useMemo(
    () => coverageContext(branches, coverage, result?.location_id ?? undefined),
    [branches, coverage, result?.location_id]
  );
  const overlaps = coverage?.pincodes.filter((p) => p.covered_by.length > 1).length ?? 0;

  const run = (code: string) => {
    const value = code.trim();
    if (!/^\d{6}$/.test(value)) return;
    setPin(value);
    check.mutate(value);
  };

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-col gap-3 lg:w-[360px] lg:flex-none">
        <Container className="flex flex-col gap-3 px-6 py-4" data-testid="pincode-check">
          <div>
            <Heading level="h2">{t("branches.check.title")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("branches.check.hint")}
            </Text>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(pin);
            }}
          >
            <Input
              size="small"
              inputMode="numeric"
              maxLength={6}
              placeholder="695001"
              aria-label={t("branches.check.label")}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
            <Button size="small" type="submit" isLoading={check.isPending} disabled={!/^\d{6}$/.test(pin)}>
              {t("branches.check.button")}
            </Button>
          </form>

          {check.isError && (
            <Text size="small" className="text-ui-fg-error">
              {(check.error as Error).message}
            </Text>
          )}

          {result && (
            <div
              className={`rounded-lg border px-4 py-3 ${
                result.deliverable && result.location_id
                  ? "border-ui-tag-green-border bg-ui-tag-green-bg"
                  : "border-ui-tag-orange-border bg-ui-tag-orange-bg"
              }`}
              data-testid="pincode-check-result"
            >
              {result.deliverable && result.location_id ? (
                <>
                  <Text size="small" weight="plus">
                    {t("branches.check.servedBy", { name: result.location_name })}
                  </Text>
                  {(() => {
                    const served = result.covering_branches.find((b) => b.id === result.location_id);
                    return served?.distance_km !== null && served?.distance_km !== undefined ? (
                      <Text size="small">{t("branches.check.distance", { km: served.distance_km })}</Text>
                    ) : null;
                  })()}
                </>
              ) : result.deliverable ? (
                <Text size="small" weight="plus">
                  {t("branches.check.storeWide")}
                </Text>
              ) : (
                <>
                  <Text size="small" weight="plus">
                    {t("branches.check.notDelivered", { pin: check.variables })}
                  </Text>
                  {asked > 0 && <Text size="small">{t("branches.check.asked", { count: asked })}</Text>}
                </>
              )}
              {result.covering_branches
                .filter((b) => b.id !== result.location_id)
                .map((b) => (
                  <Text key={b.id} size="small" className="text-ui-fg-subtle">
                    {b.skipped
                      ? t(`branches.check.skipped.${b.skipped}`, { name: b.name })
                      : t("branches.check.alsoCovers", { name: b.name })}
                  </Text>
                ))}
              {!result.deliverable && result.nearest_branch && (
                <Text size="small" className="text-ui-fg-subtle">
                  {t("branches.check.nearest", { name: result.nearest_branch.name, km: result.nearest_branch.distance_km })}
                </Text>
              )}
              {(result.location_id || result.nearest_branch) && (
                <Button
                  size="small"
                  variant="secondary"
                  className="mt-2"
                  onClick={() =>
                    result.location_id
                      ? onOpen(result.location_id, "area")
                      : onOpen(result.nearest_branch!.id, "area", check.variables)
                  }
                >
                  {result.location_id
                    ? t("branches.check.open", { name: result.location_name })
                    : t("branches.check.addTo", { name: result.nearest_branch!.name })}
                </Button>
              )}
            </div>
          )}
        </Container>

        <Container className="px-6 py-4">
          <Heading level="h2">{t("branches.routing.title")}</Heading>
          <ol className="txt-small text-ui-fg-subtle mt-2 list-decimal pl-5">
            <li>{t("branches.routing.step1")}</li>
            <li>{t("branches.routing.step2")}</li>
            <li>{t("branches.routing.step3")}</li>
          </ol>
          <Text size="xsmall" className="text-ui-fg-subtle mt-2">
            {overlaps ? t("branches.routing.overlaps", { count: overlaps }) : t("branches.routing.noOverlaps")}
          </Text>
        </Container>
      </div>

      <Container className="flex min-w-0 flex-1 flex-col gap-3 px-6 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Heading level="h2">{t("branches.map.title")}</Heading>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("branches.map.legend")}
          </Text>
        </div>
        <CoverageMap context={context} onBranchClick={(id) => onOpen(id, "area")} />
      </Container>
    </div>
  );
};
