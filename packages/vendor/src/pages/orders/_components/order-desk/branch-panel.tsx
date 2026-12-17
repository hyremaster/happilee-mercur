import { Button, Container, Heading, Input, Table, Text, toast } from "@medusajs/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useMoveOrderBranch, type BranchOptions } from "../../_lib/order-api";

/** Compare branches for an order and move it to one that has its items and serves its address. */
export const BranchPanel = ({
  order,
  data,
  suggestedId,
  onClose,
}: {
  order: { id: string; no: string };
  data: BranchOptions;
  suggestedId?: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const move = useMoveOrderBranch(order.id);
  const [pick, setPick] = useState(suggestedId ?? "");
  const [reason, setReason] = useState("");
  const current = data.options.find((o) => o.current);
  const target = data.options.find((o) => o.id === pick);
  const isPickup = data.fulfillment_type === "pickup";

  const usable = (o: BranchOptions["options"][number]) =>
    !o.current && o.skipped !== "inactive" && o.skipped !== "online_off" && o.covers_address !== false && (o.slot?.has_room ?? true);

  const confirm = () =>
    target &&
    move.mutate(
      { location_id: target.id, reason: reason.trim() || undefined, allow_short: !target.all_in_stock },
      {
        onSuccess: () => {
          toast.success(t("orderDesk.branch.moved", { branch: target.name }));
          onClose();
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );

  return (
    <Container className="flex flex-col gap-3 px-6 py-4" aria-label={t("orderDesk.branch.title", { no: order.no })} data-testid="order-branch-panel">
      <div>
        <Heading level="h2">{t("orderDesk.branch.title", { no: order.no })}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("orderDesk.branch.hint", { branch: current?.name ?? "" })}
        </Text>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("orderDesk.branch.cols.branch")}</Table.HeaderCell>
              <Table.HeaderCell>{t("orderDesk.branch.cols.stock")}</Table.HeaderCell>
              <Table.HeaderCell>{isPickup ? t("orderDesk.branch.cols.pickup") : t("orderDesk.branch.cols.delivers")}</Table.HeaderCell>
              <Table.HeaderCell>{t("orderDesk.branch.cols.slot")}</Table.HeaderCell>
              <Table.HeaderCell />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {data.options.map((o) => {
              const missing = o.lines.filter((l) => l.available < l.needed);
              const ok = usable(o);
              return (
                <Table.Row key={o.id} className={o.id === pick ? "bg-ui-bg-highlight" : ""}>
                  <Table.Cell>
                    <div className="flex flex-col py-1.5">
                      <Text size="small" weight="plus">{o.name}</Text>
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {o.current
                          ? t("orderDesk.branch.current")
                          : o.skipped
                            ? t(`orderDesk.branch.skipped.${o.skipped}`)
                            : o.distance_km !== null
                              ? t("orderDesk.branch.km", { km: o.distance_km })
                              : ""}
                      </Text>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <Text size="small" className={missing.length ? "text-ui-fg-error" : "text-ui-tag-green-text"}>
                      {missing.length
                        ? t("orderDesk.branch.someStock", { have: o.lines.length - missing.length, total: o.lines.length })
                        : t("orderDesk.branch.allStock", { total: o.lines.length })}
                    </Text>
                    {missing.length > 0 && (
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {t("orderDesk.branch.missing", { items: missing.map((l) => l.title).join(", ") })}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <Text size="small" className={o.covers_address === false ? "text-ui-fg-error" : ""}>
                      {isPickup
                        ? t("orderDesk.branch.collectsHere")
                        : o.covers_address === null
                          ? t("orderDesk.branch.anywhere")
                          : o.covers_address
                            ? t("general.yes")
                            : t("general.no")}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <Text size="small" className={o.slot && !o.slot.has_room ? "text-ui-fg-error" : ""}>
                      {!o.slot
                        ? "—"
                        : !o.slot.has_room
                          ? t("orderDesk.branch.noRoom")
                          : o.slot.remaining !== null
                            ? t("orderDesk.branch.room", { count: o.slot.remaining })
                            : t("orderDesk.branch.sameSlot")}
                    </Text>
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    {ok && (
                      <Button size="small" variant={o.id === pick ? "primary" : "secondary"} aria-pressed={o.id === pick} onClick={() => setPick(o.id)}>
                        {o.id === pick ? t("orderDesk.branch.chosen") : t("orderDesk.branch.choose")}
                      </Button>
                    )}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </div>
      <div className="flex max-w-md flex-col gap-1">
        <label htmlFor="move-reason" className="txt-small">
          {t("orderDesk.branch.reason")}
        </label>
        <Input id="move-reason" size="small" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("orderDesk.branch.reasonPlaceholder")} />
      </div>
      <Text size="small" className="text-ui-fg-subtle">
        {target
          ? t(isPickup ? "orderDesk.branch.notePickup" : "orderDesk.branch.note", { from: current?.name ?? "", to: target.name })
          : t("orderDesk.branch.noteNone")}
        {target && !target.all_in_stock ? ` ${t("orderDesk.branch.shortToo")}` : ""}
      </Text>
      <div className="flex gap-2">
        <Button size="small" variant="secondary" onClick={onClose}>
          {t("orderDesk.branch.keep", { branch: current?.name ?? "" })}
        </Button>
        <Button size="small" disabled={!target} isLoading={move.isPending} onClick={confirm}>
          {target ? t("orderDesk.branch.move", { branch: target.name }) : t("orderDesk.branch.pick")}
        </Button>
      </div>
    </Container>
  );
};
