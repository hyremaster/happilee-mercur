import { Badge, Button, Container, Heading, Select, Text, toast } from "@medusajs/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import {
  useMarkOrderPaymentAsPaid,
  useOrderStoreStatus,
  useUpdateOrderStoreStatus,
} from "@hooks/api/orders";

import { refreshOrders, useBranchOptions } from "../../_lib/order-api";
import {
  actionLabel,
  clock,
  dueFrom,
  formatMinutes,
  isFinished,
  minutesSince,
  nextStatus,
  slotLabel,
  statusPath,
  tint,
  WAIT_LIMIT_MIN,
  type FulfillmentType,
  type StatusConfig,
  type StockMode,
} from "../../_lib/order-logic";
import { BranchPanel } from "./branch-panel";
import { useVendorAccess } from "@hooks/api/roles";
import { FulfilmentCard, type OrderFulfillment } from "./fulfilment-card";

type Money = number | undefined;
export type WorkspaceOrder = {
  id: string;
  display_id?: number;
  custom_display_id?: string | null;
  created_at: string;
  email?: string | null;
  currency_code?: string;
  total?: Money;
  item_total?: Money;
  subtotal?: Money;
  shipping_total?: Money;
  discount_total?: Money;
  payment_status?: string;
  customer?: { first_name?: string | null; last_name?: string | null; phone?: string | null; email?: string | null } | null;
  shipping_address?: {
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    address_1?: string | null;
    address_2?: string | null;
    city?: string | null;
    postal_code?: string | null;
    metadata?: Record<string, unknown> | null;
  } | null;
  items?: Array<{
    id: string;
    title?: string | null;
    variant_title?: string | null;
    thumbnail?: string | null;
    quantity: number;
    unit_price?: number;
    subtotal?: number;
    requires_shipping?: boolean | null;
    variant?: { sku?: string | null } | null;
    detail?: { fulfilled_quantity?: number } | null;
  }>;
  fulfillments?: OrderFulfillment[];
  payment_mode?: "cod" | "online" | null;
  fulfillment_type?: FulfillmentType;
  stock_location?: { id: string; name: string } | null;
  delivery_slot?: { starts_at?: string | null; ends_at?: string | null } | null;
};

type StatusData = {
  current: string;
  allowed_next: string[];
  statuses: StatusConfig[];
  history: Array<{ id: string; status: string; note: string | null; created_at: string }>;
  fulfillment_type?: FulfillmentType;
  stock_mode?: StockMode;
};

const CANCEL_REASONS = ["stock", "customer", "address", "prescription", "other"] as const;

export const OrderWorkspace = ({ order }: { order: WorkspaceOrder }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: statusRaw } = useOrderStoreStatus(order.id);
  const status = statusRaw as unknown as StatusData | undefined;
  const { data: branchData } = useBranchOptions(order.id);
  const update = useUpdateOrderStoreStatus(order.id);
  const markPaid = useMarkOrderPaymentAsPaid(order.id);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState<(typeof CANCEL_REASONS)[number]>("stock");
  const [branchOpen, setBranchOpen] = useState(false);

  const words = { today: t("orderDesk.today"), tomorrow: t("orderDesk.tomorrow") };
  const money = (amount: Money) =>
    typeof amount === "number"
      ? new Intl.NumberFormat(undefined, { style: "currency", currency: (order.currency_code ?? "inr").toUpperCase(), maximumFractionDigits: 2 }).format(amount)
      : "—";

  const statuses = status?.statuses ?? [];
  const method: FulfillmentType = status?.fulfillment_type ?? order.fulfillment_type ?? null;
  const current = status?.current ?? "order_placed";
  const config = statuses.find((s) => s.status === current);
  const next = status ? nextStatus(statuses, current, method) : null;
  const canMoveNext = !!next && !!status?.allowed_next.includes(next.status);
  const finished = isFinished(current);
  const stockMode: StockMode = status?.stock_mode ?? "manual";
  const currentBranch = branchData?.options.find((o) => o.current);

  // What the signed-in member may do here. An order moved away from their
  // branches stays readable but can't be changed by them.
  const { access, can } = useVendorAccess();
  const currentLocationId = branchData?.current_location_id ?? order.stock_location?.id ?? null;
  const movedAway =
    access?.location_access === "selected" &&
    !!currentLocationId &&
    !access.location_ids.includes(currentLocationId);
  const may = (key: string) => can(key) && !movedAway;
  const suggested = branchData?.options.find(
    (o) => !o.current && o.all_in_stock && o.covers_address !== false && !o.skipped && (o.slot?.has_room ?? true)
  );
  const shortLines = currentBranch?.lines.filter((l) => l.available < l.needed) ?? [];

  const placedMin = minutesSince(order.created_at);
  const due = dueFrom(order.delivery_slot, method);
  const isPickup = method === "pickup";
  const name =
    [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(" ") ||
    [order.shipping_address?.first_name, order.shipping_address?.last_name].filter(Boolean).join(" ") ||
    "—";
  const phone = order.customer?.phone ?? order.shipping_address?.phone ?? null;

  // History, oldest first, to time each step.
  const history = [...(status?.history ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const reachedAt = (s: string) => history.filter((h) => h.status === s).slice(-1)[0]?.created_at;
  const path = statusPath(statuses, method);
  const idx = path.findIndex((s) => s.status === current);

  let alert: { text: string; tone: "red" | "orange"; action?: string } | null = null;
  if (!finished && shortLines.length && !branchData?.has_fulfillment) {
    alert = {
      text: suggested
        ? t("orderDesk.detail.alerts.shortSuggest", { count: shortLines.length, branch: currentBranch?.name, other: suggested.name })
        : t("orderDesk.detail.alerts.short", { count: shortLines.length, branch: currentBranch?.name }),
      tone: "red",
      action: suggested ? t("orderDesk.detail.moveTo", { branch: suggested.name }) : t("orderDesk.detail.changeBranch"),
    };
  } else if (current === path[0]?.status && placedMin > WAIT_LIMIT_MIN) {
    alert = { text: t("orderDesk.detail.alerts.waiting", { time: formatMinutes(placedMin) }), tone: "red" };
  } else if (!finished && due?.urgent) {
    alert = {
      text: due.late
        ? t("orderDesk.due.late", { time: formatMinutes(due.minutes) })
        : t(isPickup ? "orderDesk.detail.alerts.pickupSoon" : "orderDesk.detail.alerts.slotSoon", { time: formatMinutes(due.minutes) }),
      tone: "red",
    };
  }

  const moveTo = (target: StatusConfig, note?: string) =>
    update.mutate(
      { status: target.status, ...(note ? { note } : {}) },
      {
        onSuccess: () => {
          toast.success(t("orderDesk.detail.movedTo", { status: target.display_name }));
          void refreshOrders();
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );

  const cancelled = statuses.find((s) => s.status === "cancelled");
  const confirmCancel = () => {
    if (!cancelled) return;
    moveTo(cancelled, t(`orderDesk.detail.cancel.reasons.${reason}`));
    setCancelOpen(false);
  };

  const timeline = [
    { key: "placed", title: t("orderDesk.detail.placed"), sub: "", at: order.created_at, color: path[0]?.color ?? "#2563EB" },
    ...history.map((h) => ({
      key: h.id,
      title: statuses.find((s) => s.status === h.status)?.display_name ?? h.status,
      sub: h.note ?? "",
      at: h.created_at,
      color: statuses.find((s) => s.status === h.status)?.color ?? "#71717A",
    })),
  ].reverse();

  const address = order.shipping_address;
  const lat = Number(address?.metadata?.latitude);
  const lng = Number(address?.metadata?.longitude);
  const mapUrl = Number.isFinite(lat) && Number.isFinite(lng) ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null;
  const codDue = order.payment_mode === "cod" && order.payment_status !== "captured" && current !== "cancelled";
  const no = order.custom_display_id ?? order.display_id;

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-col gap-3 px-6 py-4">
        <Link to="/orders" className="txt-small text-ui-fg-subtle hover:text-ui-fg-base w-fit">
          ← {t("orderDesk.detail.back")}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Heading>{t("orderDesk.detail.title", { no })}</Heading>
              {config && (
                <span className="txt-compact-small-plus inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5" style={{ background: tint(config.color) }}>
                  <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: config.color ?? "#71717A" }} />
                  {config.display_name}
                </span>
              )}
              <Badge size="2xsmall" color={codDue ? "orange" : "green"}>
                {order.payment_mode === "cod"
                  ? codDue
                    ? t(isPickup ? "orderDesk.pay.atPickup" : "orderDesk.pay.onDelivery")
                    : t("orderDesk.pay.collected")
                  : t("orderDesk.pay.paid")}
              </Badge>
            </div>
            <Text size="small" className="text-ui-fg-subtle">
              {t("orderDesk.detail.subtitle", {
                time: clock(order.created_at),
                ago: formatMinutes(placedMin),
                method: t(isPickup ? "orderDesk.pickup" : "orderDesk.delivery"),
                branch: currentBranch?.name ?? order.stock_location?.name ?? "—",
              })}
            </Text>
          </div>
          {movedAway && (
            <Text size="small" className="text-ui-fg-subtle basis-full">
              {t("orderDesk.detail.movedAway", {
                branch: currentBranch?.name ?? order.stock_location?.name ?? "—",
              })}
            </Text>
          )}
          <div className="flex flex-wrap gap-2">
            {phone && (
              <Button size="small" variant="secondary" asChild>
                <a href={`tel:${phone}`}>{t("orderDesk.detail.call")}</a>
              </Button>
            )}
            {!finished && cancelled && may("order:cancel") && (
              <Button size="small" variant="secondary" className="text-ui-fg-error" onClick={() => setCancelOpen(true)}>
                {t("orderDesk.detail.cancel.button")}
              </Button>
            )}
            {canMoveNext && next && may("order:update") && (
              <Button size="small" isLoading={update.isPending} onClick={() => moveTo(next)} data-testid="order-next-step">
                {actionLabel(next, t)}
              </Button>
            )}
          </div>
        </div>

        {path.length > 0 && (
          <ol aria-label={t("orderDesk.detail.progress")} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${path.length + (current === "cancelled" ? 1 : 0)}, minmax(0, 1fr))` }}>
            {path.map((s, i) => {
              const done = current !== "cancelled" && idx >= 0 && i <= idx;
              const at = i === 0 ? order.created_at : reachedAt(s.status);
              return (
                <li key={s.status} className="flex min-w-0 flex-col gap-1">
                  <span aria-hidden="true" className="h-1 rounded-full" style={{ background: done ? s.color ?? "#18181B" : "var(--border-base)" }} />
                  <Text size="xsmall" weight={i === idx ? "plus" : "regular"} className={`truncate ${done ? "" : "text-ui-fg-muted"}`}>
                    {s.display_name}
                  </Text>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {done && at ? clock(at) : " "}
                  </Text>
                </li>
              );
            })}
            {current === "cancelled" && cancelled && (
              <li className="flex min-w-0 flex-col gap-1">
                <span aria-hidden="true" className="bg-ui-tag-red-icon h-1 rounded-full" />
                <Text size="xsmall" weight="plus" className="text-ui-fg-error truncate">
                  {cancelled.display_name}
                </Text>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {reachedAt("cancelled") ? clock(reachedAt("cancelled") as string) : ""}
                </Text>
              </li>
            )}
          </ol>
        )}

        {alert && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 ${alert.tone === "red" ? "bg-ui-tag-red-bg text-ui-tag-red-text" : "bg-ui-tag-orange-bg text-ui-tag-orange-text"}`}
            aria-live="polite"
          >
            <Text size="small" weight="plus">
              {alert.text}
            </Text>
            {alert.action && may("order:move_branch") && (
              <Button size="small" variant="secondary" onClick={() => setBranchOpen(true)}>
                {alert.action}
              </Button>
            )}
          </div>
        )}
      </Container>

      {cancelOpen && cancelled && (
        <Container className="flex flex-col gap-3 px-6 py-4" aria-label={t("orderDesk.detail.cancel.title", { no })}>
          <Heading level="h2">{t("orderDesk.detail.cancel.title", { no })}</Heading>
          <div className="flex max-w-sm flex-col gap-1">
            <Text size="small">{t("orderDesk.detail.cancel.reason")}</Text>
            <Select value={reason} onValueChange={(v) => setReason(v as (typeof CANCEL_REASONS)[number])}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {CANCEL_REASONS.map((r) => (
                  <Select.Item key={r} value={r}>
                    {t(`orderDesk.detail.cancel.reasons.${r}`)}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {order.payment_mode === "cod" ? t("orderDesk.detail.cancel.noRefund") : t("orderDesk.detail.cancel.refund", { amount: money(order.total) })}{" "}
            {t("orderDesk.detail.cancel.stock")}
          </Text>
          <div className="flex gap-2">
            <Button size="small" variant="secondary" onClick={() => setCancelOpen(false)}>
              {t("orderDesk.detail.cancel.keep")}
            </Button>
            <Button size="small" variant="danger" isLoading={update.isPending} onClick={confirmCancel}>
              {t("orderDesk.detail.cancel.confirm")}
            </Button>
          </div>
        </Container>
      )}

      {branchOpen && branchData && (
        <BranchPanel order={{ id: order.id, no: String(no) }} data={branchData} suggestedId={suggested?.id} onClose={() => setBranchOpen(false)} />
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Container className="divide-y p-0" data-testid="order-items">
            <div className="flex items-center justify-between px-6 py-3">
              <Heading level="h2">{t("orderDesk.detail.items")}</Heading>
            </div>
            {(order.items ?? []).map((item) => {
              const fulfilled = Number(item.detail?.fulfilled_quantity ?? 0);
              const line = currentBranch?.lines.find((l) => l.line_item_id === item.id);
              const stockText =
                fulfilled >= item.quantity
                  ? t("orderDesk.detail.stock.fulfilled")
                  : line
                    ? line.available >= line.needed
                      ? t("orderDesk.detail.stock.free", { count: line.available, branch: currentBranch?.name })
                      : line.available > 0
                        ? t("orderDesk.detail.stock.only", { count: line.available, branch: currentBranch?.name })
                        : t("orderDesk.detail.stock.none", { branch: currentBranch?.name })
                    : "";
              const short = !!line && line.available < line.needed && fulfilled < item.quantity;
              return (
                <div key={item.id} className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 px-6 py-3">
                  <div className="bg-ui-bg-component size-11 overflow-hidden rounded-lg">
                    {item.thumbnail && <img src={item.thumbnail} alt="" className="size-full object-cover" />}
                  </div>
                  <div className="min-w-0">
                    <Text size="small" weight="plus" className="truncate">
                      {item.title}
                    </Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {[item.variant_title, item.variant?.sku ? `SKU ${item.variant.sku}` : null].filter(Boolean).join(" · ")}
                    </Text>
                    {stockText && (
                      <Text size="xsmall" className={short ? "text-ui-fg-error font-medium" : fulfilled >= item.quantity ? "text-ui-tag-green-text" : "text-ui-fg-subtle"}>
                        {stockText}
                      </Text>
                    )}
                  </div>
                  <div className="text-right">
                    <Text size="small">
                      <span className="text-ui-fg-subtle">
                        {item.quantity} × {money(item.unit_price)}
                      </span>{" "}
                      <span className="font-medium">{money(item.subtotal ?? (item.unit_price ?? 0) * item.quantity)}</span>
                    </Text>
                    {short && !branchData?.has_fulfillment && may("order:move_branch") && (
                      <Button size="small" variant="transparent" className="text-ui-fg-interactive px-0" onClick={() => setBranchOpen(true)}>
                        {t("orderDesk.detail.changeBranch")}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 px-6 py-3">
              <Text size="small" className="text-ui-fg-subtle">{t("orderDesk.detail.totals.subtotal")}</Text>
              <Text size="small" className="text-right">{money(order.item_total ?? order.subtotal)}</Text>
              <Text size="small" className="text-ui-fg-subtle">{t("orderDesk.detail.totals.delivery")}</Text>
              <Text size="small" className="text-right">{money(order.shipping_total)}</Text>
              {!!order.discount_total && (
                <>
                  <Text size="small" className="text-ui-fg-subtle">{t("orderDesk.detail.totals.discount")}</Text>
                  <Text size="small" className="text-right">−{money(order.discount_total)}</Text>
                </>
              )}
              <Text size="small" weight="plus">{t("orderDesk.detail.totals.total")}</Text>
              <Text size="small" weight="plus" className="text-right">{money(order.total)}</Text>
            </div>
          </Container>

          {stockMode === "manual" ? (
            <FulfilmentCard
              order={order}
              branchNames={new Map((branchData?.options ?? []).map((o) => [o.id, o.name]))}
              isPickup={isPickup}
              canDeliverStatus={status?.allowed_next.includes("delivered") ? statuses.find((s) => s.status === "delivered") ?? null : null}
              onDeliverStatus={(s) => moveTo(s)}
              finished={finished}
            />
          ) : (
            <Container className="flex flex-col gap-2 px-6 py-4" data-testid="order-billing">
              <div className="flex items-center justify-between gap-2">
                <Heading level="h2">{t("orderDesk.detail.billing.title")}</Heading>
                <Badge size="2xsmall" color="grey">
                  {t("orderDesk.detail.billing.notConnected")}
                </Badge>
              </div>
              <Text size="small" className="text-ui-fg-subtle">
                {t("orderDesk.detail.billing.body", { branch: currentBranch?.name ?? order.stock_location?.name ?? "" })}
              </Text>
            </Container>
          )}

          <Container className="flex flex-col gap-2 px-6 py-4" data-testid="order-payment">
            <div className="flex items-center justify-between">
              <Heading level="h2">{t("orderDesk.detail.payment.title")}</Heading>
              <Badge size="2xsmall" color={codDue ? "orange" : "green"}>
                {codDue ? t("orderDesk.detail.payment.toCollect") : t("orderDesk.pay.paid")}
              </Badge>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-1">
              <Text size="small" className="text-ui-fg-subtle">
                {order.payment_mode === "cod"
                  ? t(isPickup ? "orderDesk.detail.payment.codPickup" : "orderDesk.detail.payment.cod")
                  : t("orderDesk.detail.payment.online")}
              </Text>
              <Text size="small" className="text-right">{money(order.total)}</Text>
            </div>
            {codDue && may("order:collect_payment") && (
              <div className="bg-ui-tag-orange-bg flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2">
                <Text size="small" className="text-ui-tag-orange-text">
                  {t(isPickup ? "orderDesk.detail.payment.collectCounter" : "orderDesk.detail.payment.collectDoor", { amount: money(order.total) })}
                </Text>
                <Button
                  size="small"
                  variant="secondary"
                  isLoading={markPaid.isPending}
                  onClick={() =>
                    markPaid.mutate(undefined, {
                      onSuccess: () => toast.success(t("orderDesk.detail.payment.collected")),
                      onError: (e: Error) => toast.error(e.message),
                    })
                  }
                >
                  {t("orderDesk.detail.payment.markCollected")}
                </Button>
              </div>
            )}
          </Container>

          <Container className="flex flex-col gap-2 px-6 py-4" data-testid="order-activity">
            <Heading level="h2">{t("orderDesk.detail.activity")}</Heading>
            <ol className="flex flex-col">
              {timeline.map((ev) => (
                <li key={ev.key} className="grid grid-cols-[16px_minmax(0,1fr)_auto] gap-2 py-1.5">
                  <span aria-hidden="true" className="mt-1.5 size-2.5 rounded-full" style={{ background: ev.color }} />
                  <div>
                    <Text size="small" weight="plus">{ev.title}</Text>
                    {ev.sub && <Text size="xsmall" className="text-ui-fg-subtle">{ev.sub}</Text>}
                  </div>
                  <Text size="xsmall" className="text-ui-fg-subtle whitespace-nowrap">{clock(ev.at)}</Text>
                </li>
              ))}
            </ol>
          </Container>
        </div>

        <div className="flex flex-col gap-3 lg:w-[320px] lg:flex-none">
          <Container className="flex flex-col gap-1 px-6 py-4" data-testid="order-branch">
            <Heading level="h2">{t("orderDesk.detail.branch.title")}</Heading>
            <Text size="base" weight="plus">{currentBranch?.name ?? order.stock_location?.name ?? "—"}</Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {branchData?.has_fulfillment ? t("orderDesk.detail.branch.fulfilled") : t("orderDesk.detail.branch.held")}
            </Text>
            {!finished && !branchData?.has_fulfillment && (branchData?.options.length ?? 0) > 1 && may("order:move_branch") && (
              <Button size="small" variant="secondary" className="mt-2 w-fit" onClick={() => setBranchOpen(true)}>
                {t("orderDesk.detail.changeBranch")}
              </Button>
            )}
            {!finished && branchData?.has_fulfillment && (
              <Text size="xsmall" className="text-ui-fg-subtle mt-1">
                {t("orderDesk.detail.branch.locked")}
              </Text>
            )}
          </Container>

          <Container className="flex flex-col gap-1 px-6 py-4" data-testid="order-delivery">
            <Heading level="h2">{t(isPickup ? "orderDesk.pickup" : "orderDesk.delivery")}</Heading>
            <Text size="base" weight="plus">{slotLabel(order.delivery_slot, words) ?? "—"}</Text>
            {due && !finished && (
              <Text size="small" className={due.urgent ? "text-ui-fg-error font-medium" : "text-ui-fg-subtle"}>
                {due.late
                  ? t("orderDesk.due.late", { time: formatMinutes(due.minutes) })
                  : t(isPickup ? "orderDesk.due.pickup" : "orderDesk.due.slot", { time: formatMinutes(due.minutes) })}
              </Text>
            )}
            {!isPickup && address && (
              <>
                <Text size="small" className="text-ui-fg-subtle mt-2">
                  {[address.address_1, address.address_2, address.city, address.postal_code].filter(Boolean).join(", ")}
                </Text>
                {mapUrl && (
                  <a href={mapUrl} target="_blank" rel="noreferrer" className="txt-compact-small text-ui-fg-interactive">
                    {t("orderDesk.detail.openMap")}
                  </a>
                )}
              </>
            )}
          </Container>

          <Container className="flex flex-col gap-1 px-6 py-4" data-testid="order-customer">
            <Heading level="h2">{t("orderDesk.detail.customer")}</Heading>
            <Text size="small" weight="plus">{name}</Text>
            {phone && <Text size="small" className="text-ui-fg-subtle">{phone}</Text>}
            {(order.customer?.email ?? order.email) && (
              <Text size="small" className="text-ui-fg-subtle">{order.customer?.email ?? order.email}</Text>
            )}
          </Container>

          <Button size="small" variant="transparent" className="w-fit" onClick={() => navigate(`/orders/${order.id}?legacy=1`)}>
            {t("orderDesk.detail.legacy")}
          </Button>
        </div>
      </div>
    </div>
  );
};
