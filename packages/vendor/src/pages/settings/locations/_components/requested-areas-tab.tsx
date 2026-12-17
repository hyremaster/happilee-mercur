import { Button, Container, Heading, Select, Text } from "@medusajs/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useDeliveryRequests, type Coverage } from "../_lib/branch-api";
import { haversineKm, isStockOnly, type Branch } from "../_lib/branch-logic";

const DAYS = [7, 30, 90];

/** Pincodes shoppers asked the store to deliver to, with a one-click way to start. */
export const RequestedAreasTab = ({
  branches,
  coverage,
  onOpen,
}: {
  branches: Branch[];
  coverage: Coverage | undefined;
  onOpen: (id: string, tab?: string, include?: string) => void;
}) => {
  const { t } = useTranslation();
  const [days, setDays] = useState(30);
  const { data: requests = [], isPending } = useDeliveryRequests(days);
  const pinOf = new Map((coverage?.pincodes ?? []).map((p) => [p.postal_code, p]));
  const candidates = branches.filter(
    (b) => b.is_active && !isStockOnly(b) && b.latitude !== null && b.longitude !== null
  );

  const nearest = (code: string) => {
    const p = pinOf.get(code);
    if (!p) return null;
    return (
      candidates
        .map((b) => ({
          branch: b,
          km: Math.round(haversineKm(b.latitude as number, b.longitude as number, p.latitude, p.longitude) * 10) / 10,
        }))
        .sort((a, b) => a.km - b.km)[0] ?? null
    );
  };

  return (
    <Container className="divide-y p-0" data-testid="requested-areas">
      <div className="flex flex-wrap items-start justify-between gap-2 px-6 py-4">
        <div>
          <Heading level="h2">{t("branches.requests.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.requests.hint")}
          </Text>
        </div>
        <Select size="small" value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <Select.Trigger className="w-fit" aria-label={t("branches.requests.period")}>
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {DAYS.map((d) => (
              <Select.Item key={d} value={String(d)}>
                {t("branches.requests.lastDays", { count: d })}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      </div>

      {!isPending && requests.length === 0 && (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.requests.empty")}
          </Text>
        </div>
      )}

      {requests.map((r) => {
        const covered = (pinOf.get(r.postal_code)?.covered_by.length ?? 0) > 0;
        const near = covered ? null : nearest(r.postal_code);
        return (
          <div key={r.postal_code} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
            <div className="min-w-0">
              <Text size="small" weight="plus">
                {r.postal_code}
                <span className="text-ui-fg-subtle font-normal">
                  {" · "}
                  {t("branches.requests.count", { count: r.requests })}
                  {" · "}
                  {t("branches.requests.last", { date: new Date(r.last_requested_at).toLocaleDateString() })}
                </span>
              </Text>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {covered
                  ? t("branches.requests.nowCovered")
                  : near
                    ? t("branches.requests.nearest", { name: near.branch.name, km: near.km })
                    : t("branches.requests.unknown")}
              </Text>
            </div>
            {near && (
              <Button size="small" variant="secondary" onClick={() => onOpen(near.branch.id, "area", r.postal_code)}>
                {t("branches.requests.add", { name: near.branch.name })}
              </Button>
            )}
          </div>
        );
      })}
    </Container>
  );
};
