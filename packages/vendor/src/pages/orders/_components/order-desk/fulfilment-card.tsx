import { Badge, Button, Container, Heading, Text, toast, usePrompt } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useCancelOrderFulfillment, useMarkOrderFulfillmentAsDelivered } from "@hooks/api/orders";

import { refreshOrders } from "../../_lib/order-api";
import { clock, type StatusConfig } from "../../_lib/order-logic";

export type OrderFulfillment = {
  id: string;
  location_id?: string | null;
  created_at?: string;
  shipped_at?: string | null;
  delivered_at?: string | null;
  canceled_at?: string | null;
  items?: Array<{ id: string; title?: string | null; quantity: number; line_item_id?: string | null }>;
  labels?: Array<{ tracking_number?: string | null }>;
};

type Order = {
  id: string;
  items?: Array<{ id: string; title?: string | null; quantity: number; requires_shipping?: boolean | null; detail?: { fulfilled_quantity?: number } | null }>;
  fulfillments?: OrderFulfillment[];
};

const FulfilmentRow = ({
  orderId,
  f,
  branch,
  isPickup,
  onDelivered,
}: {
  orderId: string;
  f: OrderFulfillment;
  branch: string;
  isPickup: boolean;
  onDelivered: () => void;
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const prompt = usePrompt();
  const cancel = useCancelOrderFulfillment(orderId, f.id);
  const deliver = useMarkOrderFulfillmentAsDelivered(orderId, f.id);
  const state = f.canceled_at ? "cancelled" : f.delivered_at ? (isPickup ? "picked" : "delivered") : f.shipped_at ? "shipped" : isPickup ? "ready" : "packed";
  const color = state === "cancelled" ? "red" : state === "delivered" || state === "picked" ? "green" : state === "shipped" ? "blue" : "orange";
  const tracking = (f.labels ?? []).map((l) => l.tracking_number).filter(Boolean).join(", ");

  const doCancel = async () => {
    const ok = await prompt({
      title: t("orderDesk.ful.cancelTitle"),
      description: t("orderDesk.ful.cancelBody", { branch }),
      confirmText: t("orderDesk.ful.cancel"),
      cancelText: t("actions.cancel"),
    });
    if (!ok) return;
    cancel.mutate({}, {
      onSuccess: () => {
        toast.success(t("orderDesk.ful.cancelled", { branch }));
        void refreshOrders();
      },
      onError: (e: Error) => toast.error(e.message),
    });
  };

  return (
    <div className={`flex flex-col gap-1 px-6 py-3 ${state === "cancelled" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Text size="small" weight="plus">
            {t("orderDesk.ful.from", { branch })}
          </Text>
          <Badge size="2xsmall" color={color}>
            {t(`orderDesk.ful.state.${state}`)}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {state === "packed" && (
            <Button size="small" variant="secondary" onClick={() => navigate(`${f.id}/create-shipment`)}>
              {t("orderDesk.ful.handOver")}
            </Button>
          )}
          {(state === "shipped" || state === "ready") && (
            <Button
              size="small"
              variant="secondary"
              isLoading={deliver.isPending}
              onClick={() =>
                deliver.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(t(isPickup ? "orderDesk.ful.pickedUp" : "orderDesk.ful.delivered"));
                    onDelivered();
                  },
                  onError: (e: Error) => toast.error(e.message),
                })
              }
            >
              {t(isPickup ? "orderDesk.ful.markPicked" : "orderDesk.ful.markDelivered")}
            </Button>
          )}
          {(state === "packed" || state === "ready" || state === "shipped") && (
            <Button size="small" variant="secondary" className="text-ui-fg-error" isLoading={cancel.isPending} onClick={() => void doCancel()}>
              {t("orderDesk.ful.cancel")}
            </Button>
          )}
        </div>
      </div>
      <Text size="xsmall" className="text-ui-fg-subtle">
        {state === "cancelled" ? t("orderDesk.ful.stockBack", { branch }) : t("orderDesk.ful.stockOff", { branch })}
        {f.created_at ? ` · ${clock(f.created_at)}` : ""}
      </Text>
      {(f.items ?? []).map((i) => (
        <div key={i.id} className="flex justify-between gap-2">
          <Text size="small">{i.title}</Text>
          <Text size="small" className="text-ui-fg-subtle">× {i.quantity}</Text>
        </div>
      ))}
      {tracking && (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("orderDesk.ful.tracking", { tracking })}
        </Text>
      )}
    </div>
  );
};

/** Fulfilment for stores that manage their own stock: what's left, and each fulfilment with its actions. */
export const FulfilmentCard = ({
  order,
  branchNames,
  isPickup,
  canDeliverStatus,
  onDeliverStatus,
  finished,
}: {
  order: Order;
  branchNames: Map<string, string>;
  isPickup: boolean;
  canDeliverStatus: StatusConfig | null;
  onDeliverStatus: (s: StatusConfig) => void;
  finished: boolean;
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const left = (order.items ?? [])
    .map((i) => ({ ...i, left: i.quantity - Number(i.detail?.fulfilled_quantity ?? 0) }))
    .filter((i) => i.left > 0);
  const fulfillments = order.fulfillments ?? [];
  const active = fulfillments.filter((f) => !f.canceled_at);
  const allDone = active.length > 0 && active.every((f) => f.delivered_at);
  const requiresShipping = (order.items ?? []).some((i) => i.requires_shipping !== false);
  const state = finished && !active.length ? null : !left.length ? (allDone ? "completed" : "fulfilled") : active.length ? "partly" : "none";

  // Delivering the last fulfilment also moves the order to its delivered status.
  const afterDelivered = () => {
    void refreshOrders();
    if (canDeliverStatus && !left.length) onDeliverStatus(canDeliverStatus);
  };

  return (
    <Container className="divide-y p-0" data-testid="order-fulfilment">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
        <div className="flex items-center gap-2">
          <Heading level="h2">{t("orderDesk.ful.title")}</Heading>
          {state && (
            <Badge size="2xsmall" color={state === "none" ? "grey" : state === "partly" ? "orange" : "green"}>
              {t(`orderDesk.ful.summary.${state}`)}
            </Badge>
          )}
        </div>
        {left.length > 0 && !finished && (
          <Button size="small" onClick={() => navigate(`fulfillment?requires_shipping=${requiresShipping}`)}>
            {t("orderDesk.ful.fulfil")}
          </Button>
        )}
      </div>
      {left.length > 0 && !finished && (
        <div className="flex flex-col gap-1 px-6 py-3">
          <Text size="xsmall" weight="plus" className="text-ui-tag-orange-text">
            {t("orderDesk.ful.notYet")}
          </Text>
          {left.map((i) => (
            <div key={i.id} className="flex justify-between gap-2">
              <Text size="small">{i.title}</Text>
              <Text size="small" className="text-ui-fg-subtle">
                {t("orderDesk.ful.leftOf", { left: i.left, total: i.quantity })}
              </Text>
            </div>
          ))}
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("orderDesk.ful.hint")}
          </Text>
        </div>
      )}
      {fulfillments.map((f) => (
        <FulfilmentRow
          key={f.id}
          orderId={order.id}
          f={f}
          branch={(f.location_id && branchNames.get(f.location_id)) || t("orderDesk.ful.branch")}
          isPickup={isPickup}
          onDelivered={afterDelivered}
        />
      ))}
    </Container>
  );
};
