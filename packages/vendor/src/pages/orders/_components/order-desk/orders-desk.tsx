import { ArrowLongRight } from "@medusajs/icons";
import { Button, Checkbox, Container, Heading, Input, Select, Table, Text, toast } from "@medusajs/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useOrders } from "@hooks/api/orders";
import { useStockLocations } from "@hooks/api/stock-locations";
import { fetchQuery } from "@lib/client";

import { refreshOrders, useOrderStatusCounts } from "../../_lib/order-api";
import {
  actionLabel,
  dueFrom,
  formatMinutes,
  isFinished,
  minutesSince,
  nextStatus,
  slotLabel,
  tint,
  WAIT_LIMIT_MIN,
  type FulfillmentType,
  type StatusConfig,
} from "../../_lib/order-logic";

const PAGE_SIZE = 20;

type OrderRow = {
  id: string;
  display_id?: number;
  custom_display_id?: string | null;
  created_at: string;
  total?: number;
  summary?: { current_order_total?: number | string | null } | null;
  currency_code?: string;
  customer?: { first_name?: string | null; last_name?: string | null; phone?: string | null } | null;
  shipping_address?: { first_name?: string | null; last_name?: string | null; phone?: string | null } | null;
  items?: Array<{ title?: string | null; quantity?: number }>;
  item_count?: number;
  store_status?: { status: string; display_name: string; color?: string | null };
  fulfillment_type?: FulfillmentType;
  stock_location?: { id: string; name: string } | null;
  delivery_slot?: { starts_at?: string | null; ends_at?: string | null } | null;
};

const FIELDS = [
  "id",
  "display_id",
  "custom_display_id",
  "created_at",
  // Stored total: same as `total` but not recalculated for every row.
  "*summary",
  "currency_code",
  "customer.first_name",
  "customer.last_name",
  "customer.phone",
  "shipping_address.first_name",
  "shipping_address.last_name",
  "shipping_address.phone",
  "items.title",
  "items.quantity",
].join(",");

type View = "action" | "all" | "done";

/** A short, pleasant two-note chime for new orders (no audio file needed). */
function playChime() {
  try {
    const AudioCtx = window.AudioContext;
    const ctx = new AudioCtx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.32);
    });
  } catch {
    // Audio unavailable: the badge still shows the new order.
  }
}

const money = (amount: number | undefined, currency = "inr") =>
  typeof amount === "number"
    ? new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 0 }).format(amount)
    : "—";

export const OrdersDesk = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: meta } = useOrderStatusCounts();
  const statuses: StatusConfig[] = meta?.statuses ?? [];
  const { stock_locations: branches = [] } = useStockLocations(
    { fields: "id,name", limit: 100 },
    { staleTime: 5 * 60_000 } as Parameters<typeof useStockLocations>[1]
  );

  const status = params.get("store_status") ?? "";
  const view = (params.get("view") as View) || "action";
  const branch = params.get("stock_location_id") ?? "";
  const offset = Number(params.get("offset") ?? 0);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [chime, setChime] = useState(() => localStorage.getItem("orders-chime") !== "off");
  // Show the pinned column's shadow only while the table scrolls sideways under it.
  const scroller = useRef<HTMLDivElement | null>(null);
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => setOverflowing(el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    el.addEventListener("scroll", check, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, []);

  const setParam = (patch: Record<string, string | null>) =>
    setParams((p) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
      if (!("offset" in patch)) p.delete("offset");
      return p;
    });

  useEffect(() => {
    const id = setTimeout(() => {
      if ((params.get("q") ?? "") !== q) setParam({ q: q.trim() || null });
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const openStatuses = statuses.filter((s) => !isFinished(s.status)).map((s) => s.status);
  const storeStatusFilter = status
    ? [status]
    : view === "action"
      ? openStatuses
      : view === "done"
        ? ["delivered", "cancelled"]
        : undefined;

  const { orders = [], count = 0, isPending, refetch } = useOrders(
    {
      fields: FIELDS,
      limit: PAGE_SIZE,
      offset,
      order: "-created_at",
      ...(params.get("q") ? { q: params.get("q") as string } : {}),
      ...(storeStatusFilter?.length ? { store_status: storeStatusFilter } : {}),
      ...(branch ? { stock_location_id: [branch] } : {}),
    } as Record<string, unknown>,
    {
      // "Needs action" depends on the store's statuses: wait for them so the
      // list loads once, not once unfiltered and again filtered.
      enabled: !!meta || view !== "action" || !!status,
      // No timer here: the light status counts poll every 30 s, and the list
      // reloads when they change (below).
    } as Parameters<typeof useOrders>[1]
  );
  const rows = orders as unknown as OrderRow[];

  // Reload the list only when the counts say something changed.
  const countsKey = meta ? JSON.stringify(meta.counts) : "";
  const lastCounts = useRef<string>("");
  useEffect(() => {
    if (!countsKey) return;
    if (lastCounts.current && lastCounts.current !== countsKey) refetch();
    lastCounts.current = countsKey;
  }, [countsKey, refetch]);

  // New-order chime: when the waiting count goes up.
  const firstStatus = statuses[0]?.status ?? "order_placed";
  const waiting = meta?.counts[firstStatus] ?? 0;
  const lastWaiting = useRef<number | null>(null);
  useEffect(() => {
    if (lastWaiting.current !== null && waiting > lastWaiting.current && chime) playChime();
    lastWaiting.current = waiting;
  }, [waiting, chime]);

  const sorted = useMemo(() => {
    if (view !== "action") return rows;
    const urgency = (r: OrderRow) => dueFrom(r.delivery_slot, r.fulfillment_type ?? null)?.minutes ?? 10_000;
    return [...rows].sort((a, b) => urgency(a) - urgency(b));
  }, [rows, view]);

  const nextOf = (r: OrderRow) =>
    r.store_status ? nextStatus(statuses, r.store_status.status, r.fulfillment_type ?? null) : null;

  const advance = async (rowsToMove: OrderRow[]) => {
    setBusy(true);
    const results = await Promise.allSettled(
      rowsToMove.map((r) => {
        const n = nextOf(r);
        return n
          ? fetchQuery(`/vendor/orders/${r.id}/store-status`, { method: "POST", body: { status: n.status } })
          : Promise.reject(new Error("finished"));
      })
    );
    setBusy(false);
    const ok = results.filter((x) => x.status === "fulfilled").length;
    const failed = results.length - ok;
    if (ok) toast.success(t("orderDesk.list.moved", { count: ok }));
    if (failed) {
      const first = results.find((x) => x.status === "rejected") as PromiseRejectedResult | undefined;
      toast.error(t("orderDesk.list.moveFailed", { count: failed, reason: (first?.reason as Error)?.message ?? "" }));
    }
    setSelected([]);
    await refreshOrders();
    refetch();
  };

  const selectedRows = sorted.filter((r) => selected.includes(r.id));
  const sameNext =
    selectedRows.length > 0 &&
    selectedRows.every((r) => nextOf(r)?.status && nextOf(r)?.status === nextOf(selectedRows[0])?.status);
  const oldestMin = meta?.oldest_placed_at ? minutesSince(meta.oldest_placed_at) : 0;
  const views: View[] = ["action", "all", "done"];

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-col gap-4 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Heading>{t("orderDesk.title")}</Heading>
            <span className="txt-compact-small text-ui-tag-green-text flex items-center gap-1.5">
              <span aria-hidden="true" className="bg-ui-tag-green-icon size-2 rounded-full" />
              {t("orderDesk.live")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select size="small" value={branch || "all"} onValueChange={(v) => setParam({ stock_location_id: v === "all" ? null : v })}>
              <Select.Trigger className="w-44" aria-label={t("orderDesk.list.branch")}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="all">{t("orderDesk.list.allBranches")}</Select.Item>
                {branches.map((b) => (
                  <Select.Item key={b.id} value={b.id}>
                    {b.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
            <Input
              size="small"
              type="search"
              className="w-56"
              placeholder={t("orderDesk.list.search")}
              aria-label={t("orderDesk.list.search")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <Button
              size="small"
              variant="secondary"
              aria-pressed={chime}
              onClick={() => {
                const next = !chime;
                setChime(next);
                localStorage.setItem("orders-chime", next ? "on" : "off");
                if (next) playChime();
              }}
            >
              {chime ? t("orderDesk.list.chimeOn") : t("orderDesk.list.chimeOff")}
            </Button>
          </div>
        </div>

        <fieldset className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2">
          <legend className="sr-only">{t("orderDesk.list.byStatus")}</legend>
          {statuses.map((s) => {
            const on = status === s.status;
            const n = meta?.counts[s.status] ?? 0;
            const sub =
              s.status === firstStatus
                ? n
                  ? t("orderDesk.list.oldestWaiting", { time: formatMinutes(oldestMin) })
                  : t("orderDesk.list.noneWaiting")
                : isFinished(s.status)
                  ? t("orderDesk.list.today")
                  : "";
            return (
              <button
                key={s.status}
                type="button"
                aria-pressed={on}
                onClick={() => setParam({ store_status: on ? null : s.status })}
                className="rounded-lg border px-3 py-2 text-left transition-colors"
                style={{ borderColor: on ? s.color ?? undefined : undefined, background: on ? tint(s.color) : undefined }}
              >
                <span className="txt-compact-xsmall text-ui-fg-subtle flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: s.color ?? "#71717A" }} />
                  {s.display_name}
                </span>
                <Text size="xlarge" weight="plus">
                  {n}
                </Text>
                <Text
                  size="xsmall"
                  className={s.status === firstStatus && n && oldestMin > WAIT_LIMIT_MIN ? "text-ui-fg-error" : "text-ui-fg-subtle"}
                >
                  {sub || " "}
                </Text>
              </button>
            );
          })}
        </fieldset>
      </Container>

      {selected.length > 0 && (
        <div className="bg-ui-contrast-bg-base text-ui-contrast-fg-primary flex flex-wrap items-center gap-2 rounded-xl px-4 py-2" data-testid="orders-bulk-bar">
          <Text size="small" weight="plus">
            {t("orderDesk.list.selected", { count: selected.length })}
          </Text>
          <Button size="small" variant="secondary" isLoading={busy} onClick={() => void advance(selectedRows)}>
            {sameNext
              ? `${actionLabel(nextOf(selectedRows[0]) as StatusConfig, t)} (${selected.length})`
              : t("orderDesk.list.moveEach")}
          </Button>
          <Button size="small" variant="transparent" className="text-ui-contrast-fg-secondary ml-auto" onClick={() => setSelected([])}>
            {t("orderDesk.list.clear")}
          </Button>
        </div>
      )}

      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center gap-1 px-4 pt-2" role="tablist" aria-label={t("orderDesk.list.views")}>
          {views.map((v) => {
            const on = !status && view === v;
            return (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setParam({ view: v === "action" ? null : v, store_status: null })}
                className={`txt-compact-small-plus border-b-2 px-3 py-2 ${on ? "border-ui-fg-base text-ui-fg-base" : "text-ui-fg-subtle border-transparent"}`}
              >
                {t(`orderDesk.list.view.${v}`)}
              </button>
            );
          })}
        </div>
        <div className="overflow-x-auto" ref={scroller}>
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell className="w-8">
                  <Checkbox
                    aria-label={t("orderDesk.list.selectAll")}
                    checked={sorted.length > 0 && selected.length === sorted.length}
                    onCheckedChange={(v) => setSelected(v === true ? sorted.map((r) => r.id) : [])}
                  />
                </Table.HeaderCell>
                <Table.HeaderCell>{t("orderDesk.list.cols.order")}</Table.HeaderCell>
                <Table.HeaderCell>{t("orderDesk.list.cols.customer")}</Table.HeaderCell>
                <Table.HeaderCell>{t("orderDesk.list.cols.items")}</Table.HeaderCell>
                <Table.HeaderCell className="text-right">{t("orderDesk.list.cols.total")}</Table.HeaderCell>
                <Table.HeaderCell>{t("orderDesk.list.cols.status")}</Table.HeaderCell>
                <Table.HeaderCell>{t("orderDesk.list.cols.deliveryBranch")}</Table.HeaderCell>
                <Table.HeaderCell className={`bg-ui-bg-base sticky right-0 w-px whitespace-nowrap text-right ${overflowing ? "shadow-[-12px_0_12px_-12px_rgba(0,0,0,0.18)]" : ""}`}>
                  {t("orderDesk.list.cols.next")}
                </Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {sorted.map((r) => {
                const next = nextOf(r);
                const s = r.store_status;
                const waitMin = minutesSince(r.created_at);
                const waitingTooLong = s?.status === firstStatus && waitMin > WAIT_LIMIT_MIN;
                const due = dueFrom(r.delivery_slot, r.fulfillment_type ?? null);
                const name =
                  [r.customer?.first_name, r.customer?.last_name].filter(Boolean).join(" ") ||
                  [r.shipping_address?.first_name, r.shipping_address?.last_name].filter(Boolean).join(" ") ||
                  "—";
                const items = r.items ?? [];
                const finished = s ? isFinished(s.status) : false;
                return (
                  <Table.Row
                    key={r.id}
                    className={`group cursor-pointer ${waitingTooLong ? "bg-ui-tag-red-bg" : "bg-ui-bg-base"}`}
                    onClick={() => navigate(`/orders/${r.id}`)}
                    data-testid={`order-row-${r.id}`}
                  >
                    <Table.Cell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        aria-label={t("orderDesk.list.selectOrder", { no: r.custom_display_id ?? r.display_id })}
                        checked={selected.includes(r.id)}
                        onCheckedChange={(v) =>
                          setSelected((cur) => (v === true ? [...cur, r.id] : cur.filter((x) => x !== r.id)))
                        }
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-col whitespace-nowrap py-1.5">
                        <Text size="small" weight="plus">
                          #{r.custom_display_id ?? r.display_id}
                        </Text>
                        <Text size="xsmall" className={waitingTooLong ? "text-ui-fg-error font-medium" : "text-ui-fg-subtle"}>
                          {waitingTooLong
                            ? t("orderDesk.list.waiting", { time: formatMinutes(waitMin) })
                            : t("orderDesk.list.ago", { time: formatMinutes(waitMin) })}
                        </Text>
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-col whitespace-nowrap">
                        <Text size="small">{name}</Text>
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {r.customer?.phone ?? r.shipping_address?.phone ?? ""}
                        </Text>
                      </div>
                    </Table.Cell>
                    <Table.Cell className="max-w-[200px]">
                      <Text size="small" className="max-w-[200px] truncate">
                        {items.map((i) => `${i.quantity ?? 1}× ${i.title ?? ""}`).join(", ") || "—"}
                      </Text>
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {t("orderDesk.list.itemCount", { count: r.item_count ?? items.length })}
                      </Text>
                    </Table.Cell>
                    <Table.Cell className="text-right">
                      <Text size="small" weight="plus">
                        {money(
                          r.summary?.current_order_total != null
                            ? Number(r.summary.current_order_total)
                            : r.total,
                          r.currency_code
                        )}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      {s && (
                        <span
                          className="txt-compact-xsmall-plus inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5"
                          style={{ background: tint(s.color) }}
                        >
                          <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: s.color ?? "#71717A" }} />
                          {s.display_name}
                        </span>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-col whitespace-nowrap">
                        <Text size="small">
                          {slotLabel(r.delivery_slot, { today: t("orderDesk.today"), tomorrow: t("orderDesk.tomorrow") }) ??
                            t(r.fulfillment_type === "pickup" ? "orderDesk.pickup" : "orderDesk.delivery")}
                        </Text>
                        {due && !finished && (
                          <Text size="xsmall" className={due.urgent ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
                            {due.late
                              ? t("orderDesk.due.late", { time: formatMinutes(due.minutes) })
                              : t(r.fulfillment_type === "pickup" ? "orderDesk.due.pickup" : "orderDesk.due.slot", { time: formatMinutes(due.minutes) })}
                          </Text>
                        )}
                        {r.stock_location?.name && (
                          <Text size="xsmall" className="text-ui-fg-muted max-w-[200px] truncate" title={r.stock_location.name}>
                            {r.stock_location.name}
                          </Text>
                        )}
                      </div>
                    </Table.Cell>
                    <Table.Cell
                      className={`sticky right-0 w-px whitespace-nowrap bg-inherit text-right ${overflowing ? "shadow-[-12px_0_12px_-12px_rgba(0,0,0,0.18)]" : ""}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {next && (
                        <Button
                          size="small"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void advance([r])}
                          className="whitespace-nowrap"
                          data-testid={`order-next-${r.id}`}
                        >
                          <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: next.color ?? "#71717A" }} />
                          {actionLabel(next, t)}
                          <ArrowLongRight className="text-ui-fg-muted transition-transform group-hover:translate-x-0.5" />
                        </Button>
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table>
        </div>
        {!isPending && sorted.length === 0 && (
          <div className="px-6 py-6">
            <Text size="small" className="text-ui-fg-subtle">
              {t("orderDesk.list.empty")}
            </Text>
          </div>
        )}
        <div className="flex items-center justify-between px-6 py-3">
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("orderDesk.list.range", { from: count ? offset + 1 : 0, to: Math.min(offset + PAGE_SIZE, count), count })}
          </Text>
          <div className="flex gap-2">
            <Button size="small" variant="secondary" disabled={offset === 0} onClick={() => setParam({ offset: String(Math.max(0, offset - PAGE_SIZE)) })}>
              {t("orderDesk.list.prev")}
            </Button>
            <Button size="small" variant="secondary" disabled={offset + PAGE_SIZE >= count} onClick={() => setParam({ offset: String(offset + PAGE_SIZE) })}>
              {t("orderDesk.list.next")}
            </Button>
          </div>
        </div>
      </Container>
    </div>
  );
};
