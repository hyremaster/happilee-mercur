import { Button, Container, Input, Table, Text } from "@medusajs/ui";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Coverage } from "../_lib/branch-api";
import {
  activeAreas,
  branchIssues,
  formatWindow,
  isStockOnly,
  todaySummary,
  type Branch,
  type BranchSlots,
} from "../_lib/branch-logic";
import { BranchStatusBadge } from "./branch-status";
import { PauseBranchPrompt, usePauseBranch } from "./pause-branch-prompt";

type Filter = "all" | "attention" | "paused" | "stockOnly";

export const BranchesTable = ({
  branches,
  slotsOf,
  coverage,
  isPending,
  onOpen,
}: {
  branches: Branch[];
  slotsOf: (b: Branch) => BranchSlots | null | undefined;
  coverage: Coverage | undefined;
  isPending: boolean;
  onOpen: (id: string, tab?: string) => void;
}) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [pausing, setPausing] = useState<Branch | null>(null);
  const { resume } = usePauseBranch();

  const coveredCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of coverage?.pincodes ?? []) {
      for (const id of p.covered_by) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [coverage]);

  const matches = (b: Branch, f: Filter) =>
    f === "all" ||
    (f === "attention" && branchIssues(b, slotsOf(b)).length > 0) ||
    (f === "paused" && !!b.orders_paused) ||
    (f === "stockOnly" && isStockOnly(b));

  const needle = q.trim().toLowerCase();
  const rows = branches.filter((b) => {
    if (!matches(b, filter)) return false;
    if (!needle) return true;
    const pins = (coverage?.pincodes ?? []).filter((p) => p.covered_by.includes(b.id)).map((p) => p.postal_code);
    return [b.name, b.address?.address_1, b.address?.city, b.address?.postal_code, ...pins]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const filters: Filter[] = ["all", "attention", "paused", "stockOnly"];

  const describeArea = (b: Branch) => {
    const areas = activeAreas(b);
    if (!areas.length) return t("branches.table.noArea");
    if (areas.length > 1) return t("branches.table.areas", { count: areas.length });
    const a = areas[0];
    if (a.area_type === "radius") return t("branches.table.radius", { km: a.radius_km });
    if (a.area_type === "pincodes") return t("branches.table.pincodeList", { count: a.postal_codes?.length ?? 0 });
    if (a.area_type === "polygon") return t("branches.table.drawn");
    return t("branches.table.everywhere");
  };

  return (
    <Container className="divide-y p-0" data-testid="branches-table">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">{t("branches.table.filterLabel")}</legend>
          {filters.map((f) => {
            const count = branches.filter((b) => matches(b, f)).length;
            return (
              <Button
                key={f}
                size="small"
                variant={filter === f ? "primary" : "secondary"}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {t(`branches.table.filters.${f}`)} · {count}
              </Button>
            );
          })}
        </fieldset>
        <Input
          size="small"
          type="search"
          className="w-full sm:w-64"
          placeholder={t("branches.table.search")}
          aria-label={t("branches.table.search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="overflow-x-auto">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("branches.table.branch")}</Table.HeaderCell>
              <Table.HeaderCell>{t("branches.table.now")}</Table.HeaderCell>
              <Table.HeaderCell>{t("branches.table.today")}</Table.HeaderCell>
              <Table.HeaderCell>{t("branches.table.next")}</Table.HeaderCell>
              <Table.HeaderCell>{t("branches.table.delivers")}</Table.HeaderCell>
              <Table.HeaderCell className="text-right">
                <span className="sr-only">{t("branches.table.actions")}</span>
              </Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.map((b) => {
              const slots = slotsOf(b);
              const today = todaySummary(slots);
              const stockOnly = isStockOnly(b) || !b.is_active;
              const pct = today && today.capacity ? Math.min(100, Math.round((today.booked / today.capacity) * 100)) : 0;
              return (
                <Table.Row key={b.id} className="cursor-pointer" onClick={() => onOpen(b.id)} data-testid={`branch-row-${b.id}`}>
                  <Table.Cell>
                    <div className="flex flex-col py-2">
                      <Text size="small" weight="plus">
                        {b.name}
                      </Text>
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {[b.address?.address_1, b.address?.city].filter(Boolean).join(", ") || "—"}
                      </Text>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <BranchStatusBadge branch={b} slots={slots} withSub />
                  </Table.Cell>
                  <Table.Cell className="min-w-[150px]">
                    {stockOnly || !today ? (
                      <Text size="small" className="text-ui-fg-muted">
                        —
                      </Text>
                    ) : (
                      <div className="flex flex-col gap-1">
                        <Text size="xsmall">
                          {t("branches.table.booked", { booked: today.booked, capacity: today.capacity })}
                        </Text>
                        <div className="bg-ui-bg-component h-1.5 overflow-hidden rounded-full" aria-hidden="true">
                          <div
                            className={pct > 80 ? "bg-ui-tag-orange-icon h-full" : "bg-ui-tag-blue-icon h-full"}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <Text size="small" className={today?.next || stockOnly ? "" : "text-ui-fg-error"}>
                      {stockOnly
                        ? "—"
                        : b.orders_paused
                          ? t("branches.table.paused")
                          : today?.next
                            ? t("branches.table.today_at", { window: formatWindow(today.next.start_time, today.next.end_time) })
                            : slots === null
                              ? "—"
                              : t("branches.table.noneToday")}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col">
                      <Text size="small">{stockOnly ? "—" : describeArea(b)}</Text>
                      {!stockOnly && (
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {t("branches.table.covered", { count: coveredCount.get(b.id) ?? 0 })}
                        </Text>
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1.5">
                      {!stockOnly && (
                        <Button
                          size="small"
                          variant="secondary"
                          onClick={() => (b.orders_paused ? resume(b) : setPausing(b))}
                        >
                          {b.orders_paused ? t("branches.pause.resume") : t("branches.pause.pause")}
                        </Button>
                      )}
                      <Button size="small" variant="transparent" onClick={() => onOpen(b.id)}>
                        {t("branches.table.open")}
                      </Button>
                    </div>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </div>

      {!isPending && rows.length === 0 && (
        <div className="flex items-center justify-between gap-2 px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {branches.length ? t("branches.table.noMatch") : t("branches.table.empty")}
          </Text>
          {branches.length > 0 && (
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                setQ("");
                setFilter("all");
              }}
            >
              {t("branches.table.clear")}
            </Button>
          )}
        </div>
      )}

      <PauseBranchPrompt branch={pausing} open={!!pausing} onClose={() => setPausing(null)} />
    </Container>
  );
};
