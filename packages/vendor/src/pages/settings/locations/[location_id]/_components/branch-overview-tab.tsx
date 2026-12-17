import { Button, Container, Heading, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { useChargeRule, useDeliveryFeatures } from "../../_lib/branch-api";
import {
  activeAreas,
  activeTemplates,
  branchStatus,
  deliveryFee,
  formatWindow,
  isStockOnly,
  todaySummary,
  type Branch,
  type BranchIssue,
  type BranchSlots,
} from "../../_lib/branch-logic";

type Tab = "area" | "slots" | "details";

export const BranchOverviewTab = ({
  branch,
  slots,
  issues,
  onGo,
}: {
  branch: Branch;
  slots: BranchSlots | null | undefined;
  issues: BranchIssue[];
  onGo: (tab: Tab) => void;
}) => {
  const { t } = useTranslation();
  const features = useDeliveryFeatures();
  const { data: rule } = useChargeRule(features.fees);
  const status = branchStatus(branch, slots);
  const today = todaySummary(slots);
  const standardToday = slots?.today_capacity.slots.filter((s) => s.type === "standard") ?? [];
  const within12h = slots?.today_capacity.within_12h ?? null;
  const pickup = branch.fulfillment_methods?.includes("pickup");
  const stockOnly = isStockOnly(branch) || !branch.is_active;

  const checklist: Array<{ ok: boolean; optional?: boolean; label: string; sub: string; action?: string; tab: Tab }> = [
    {
      ok: branch.latitude !== null && branch.longitude !== null,
      label: t("branches.overview.check.pin"),
      sub:
        branch.latitude !== null
          ? t("branches.overview.check.pinOk")
          : t("branches.overview.check.pinMissing"),
      action: branch.latitude === null ? t("branches.issues.noPin.action") : undefined,
      tab: "details",
    },
    {
      ok: activeAreas(branch).length > 0,
      label: t("branches.overview.check.area"),
      sub: activeAreas(branch).length ? t("branches.overview.check.areaOk") : t("branches.issues.noArea.why"),
      action: activeAreas(branch).length ? t("actions.edit") : t("branches.issues.noArea.action"),
      tab: "area",
    },
    ...(features.slots
      ? [
          {
            ok: activeTemplates(slots).length > 0,
            label: t("branches.overview.check.slots"),
            sub: t("branches.overview.check.slotsCount", { count: activeTemplates(slots).length }),
            action: activeTemplates(slots).length ? t("actions.edit") : t("branches.issues.noSlots.action"),
            tab: "slots" as const,
          },
          {
            ok: (branch.within12h_capacity ?? 0) > 0,
            optional: true,
            label: t("branches.overview.check.express"),
            sub:
              (branch.within12h_capacity ?? 0) > 0
                ? t("branches.overview.check.expressOn", { count: branch.within12h_capacity ?? 0 })
                : t("branches.overview.check.optionalOff"),
            action: (branch.within12h_capacity ?? 0) > 0 ? undefined : t("branches.overview.check.turnOn"),
            tab: "slots" as const,
          },
        ]
      : []),
    {
      ok: !!pickup,
      optional: true,
      label: t("branches.overview.check.pickup"),
      sub: pickup ? t("branches.overview.check.pickupOn") : t("branches.overview.check.optionalOff"),
      action: pickup ? undefined : t("branches.overview.check.turnOn"),
      tab: "details",
    },
  ];

  const fee = rule ? deliveryFee(rule, { subtotal: 0, distance_km: null, within12h: false }) : null;

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {features.slots && !stockOnly && (
          <Container className="divide-y p-0" data-testid="branch-today">
            <div className="flex items-center justify-between px-6 py-4">
              <Heading level="h2">{t("branches.overview.todayTitle")}</Heading>
              {today && (
                <Text size="small" className="text-ui-fg-subtle">
                  {t("branches.table.booked", { booked: today.booked, capacity: today.capacity })}
                </Text>
              )}
            </div>
            {slots?.today_capacity.is_closed && (
              <Text size="small" className="px-6 py-4">
                {t("branches.overview.closedToday")}
              </Text>
            )}
            {!slots?.today_capacity.is_closed && standardToday.length === 0 && (
              <Text size="small" className="text-ui-fg-error px-6 py-4">
                {t("branches.overview.noSlotsToday")}
              </Text>
            )}
            {standardToday.map((s) => {
              const pct = (n: number) => `${s.capacity ? Math.min(100, (n / s.capacity) * 100) : 0}%`;
              return (
                <div key={s.key} className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-4 px-6 py-3 sm:grid-cols-[110px_minmax(0,1fr)_170px]">
                  <Text size="small" weight="plus">
                    {formatWindow(s.start_time, s.end_time)}
                  </Text>
                  <div>
                    <div className="bg-ui-bg-component flex h-2 overflow-hidden rounded-full" aria-hidden="true">
                      <div className="bg-ui-tag-blue-icon" style={{ width: pct(s.booked) }} />
                      <div className="bg-ui-tag-blue-border" style={{ width: pct(s.active_holds) }} />
                    </div>
                    <Text size="xsmall" className="text-ui-fg-subtle mt-1">
                      {t("branches.overview.slotLine", { booked: s.booked, held: s.active_holds, left: s.remaining, capacity: s.capacity })}
                    </Text>
                  </div>
                  <Text size="xsmall" className={`sm:text-right ${s.available ? "text-ui-tag-green-text" : "text-ui-fg-subtle"}`}>
                    {s.available ? t("branches.overview.slotOpen") : t("branches.overview.slotClosed")}
                  </Text>
                </div>
              );
            })}
            {within12h && (
              <div className="flex items-center justify-between px-6 py-3">
                <Text size="small">{t("branches.overview.within12h")}</Text>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("branches.overview.slotLine", {
                    booked: within12h.booked,
                    held: within12h.active_holds,
                    left: within12h.remaining,
                    capacity: within12h.capacity,
                  })}
                </Text>
              </div>
            )}
          </Container>
        )}

        <Container className="divide-y p-0" data-testid="branch-checklist">
          <div className="px-6 py-4">
            <Heading level="h2">{t("branches.overview.setupTitle")}</Heading>
          </div>
          {checklist.map((c) => (
            <div key={c.label} className="flex items-center justify-between gap-3 px-6 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`txt-compact-xsmall-plus flex size-5 flex-none items-center justify-center rounded-full ${
                    c.ok ? "bg-ui-tag-green-bg text-ui-tag-green-text" : c.optional ? "bg-ui-bg-component text-ui-fg-muted" : "bg-ui-tag-red-bg text-ui-tag-red-text"
                  }`}
                >
                  {c.ok ? "✓" : c.optional ? "–" : "!"}
                </span>
                <div className="min-w-0">
                  <Text size="small" weight="plus">
                    {c.label}
                  </Text>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {c.sub}
                  </Text>
                </div>
              </div>
              {c.action && (
                <Button size="small" variant="secondary" onClick={() => onGo(c.tab)}>
                  {c.action}
                </Button>
              )}
            </div>
          ))}
        </Container>
      </div>

      <Container className="flex flex-col gap-3 px-6 py-4 lg:w-[340px] lg:flex-none" data-testid="branch-shopper-view">
        <div>
          <Heading level="h2">{t("branches.overview.shopperTitle")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.overview.shopperHint")}
          </Text>
        </div>
        <div className="border-ui-border-base bg-ui-bg-subtle rounded-xl border p-4">
          {stockOnly ? (
            <Text size="small">{t("branches.overview.shopperHidden")}</Text>
          ) : status === "open" ? (
            <>
              <Text size="base" weight="plus">
                {today?.next
                  ? t("branches.overview.arrives", { window: formatWindow(today.next.start_time, today.next.end_time) })
                  : features.slots
                    ? t("branches.overview.noSlotLeft")
                    : t("branches.overview.deliveryOffered")}
              </Text>
              {fee && rule?.is_active && (
                <Text size="small" className="text-ui-fg-subtle">
                  {rule.free_above_subtotal !== null
                    ? t("branches.overview.feeLine", { fee: fee.amount, free: rule.free_above_subtotal })
                    : t("branches.overview.feeOnly", { fee: fee.amount })}
                </Text>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {standardToday
                  .filter((s) => s.available)
                  .slice(0, 3)
                  .map((s) => (
                    <span key={s.key} className="txt-compact-xsmall border-ui-border-base bg-ui-bg-base rounded-full border px-2.5 py-1">
                      {t("branches.overview.chipToday", { window: formatWindow(s.start_time, s.end_time) })}
                    </span>
                  ))}
                {(branch.within12h_capacity ?? 0) > 0 && (
                  <span className="txt-compact-xsmall border-ui-border-base bg-ui-bg-base rounded-full border px-2.5 py-1">
                    {t("branches.overview.chipFast")}
                  </span>
                )}
                {pickup && (
                  <span className="txt-compact-xsmall border-ui-border-base bg-ui-bg-base rounded-full border px-2.5 py-1">
                    {t("branches.overview.chipPickup")}
                  </span>
                )}
              </div>
            </>
          ) : (
            <Text size="small">
              {status === "paused" ? t("branches.overview.shopperPaused") : t("branches.overview.shopperNotOffered")}
            </Text>
          )}
        </div>
        {issues.length > 0 && (
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("branches.overview.fixFirst", { count: issues.length })}
          </Text>
        )}
      </Container>
    </div>
  );
};
