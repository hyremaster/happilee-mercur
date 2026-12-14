import { Button, Container, Heading, Input, Select, StatusBadge, Table, Text, toast, usePrompt } from "@medusajs/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  RefillReminder,
  useApproveRefillReminder,
  useCancelRefillReminder,
  useRefillReminders,
  useRestoreRefillReminder,
} from "../_lib/use-refill-reminders";

const PAGE_SIZE = 50;
const STATUSES = ["open", "sent", "cancelled", "all"] as const;
const OPEN = ["dry_run", "review", "pending", "sending"];

const statusColor = (status: string): "orange" | "blue" | "green" | "red" | "grey" =>
  status === "dry_run" || status === "review"
    ? "orange"
    : status === "pending" || status === "sending"
      ? "blue"
      : status === "sent" || status === "delivered" || status === "read"
        ? "green"
        : status === "failed"
          ? "red"
          : "grey";

/**
 * Reminders for the pharmacist to review, soonest due first. In dry run they
 * are never sent. Phones are masked; medicine names are for staff only, the
 * message itself never names a medicine.
 */
export const ReviewSection = () => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("open");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const { data, isPending, isError, error } = useRefillReminders({
    status,
    q: q || undefined,
    offset,
    limit: PAGE_SIZE,
  });
  const cancel = useCancelRefillReminder();
  const restore = useRestoreRefillReminder();
  const approve = useApproveRefillReminder();

  if (isError) {
    throw error;
  }

  const reminders = data?.refill_dispatches ?? [];
  const count = data?.count ?? 0;

  const onCancel = async (reminder: RefillReminder) => {
    const confirmed = await prompt({
      title: t("refillReminders.review.cancelTitle"),
      description: t("refillReminders.review.cancelDescription", { name: reminder.greeting_name }),
      confirmText: t("refillReminders.review.cancel"),
      cancelText: t("actions.cancel"),
    });
    if (confirmed) {
      cancel.mutate(reminder.id, {
        onSuccess: () => toast.success(t("refillReminders.review.cancelled")),
        onError: (e: Error) => toast.error(e.message),
      });
    }
  };

  const onApprove = (reminder: RefillReminder) =>
    approve.mutate(reminder.id, {
      onSuccess: () => toast.success(t("refillReminders.review.approved")),
      onError: (e: Error) => toast.error(e.message),
    });

  const onRestore = (reminder: RefillReminder) =>
    restore.mutate(reminder.id, {
      onSuccess: () => toast.success(t("refillReminders.review.restored")),
      onError: (e: Error) => toast.error(e.message),
    });

  return (
    <Container className="divide-y p-0" data-testid="refill-review-section">
      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Heading level="h2">{t("refillReminders.review.header")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("refillReminders.review.hint")}
        </Text>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-6 py-3">
        <div className="w-full flex-1">
          <Input
            size="small"
            type="search"
            placeholder={t("refillReminders.review.search")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
          />
        </div>
        <Select
          size="small"
          value={status}
          onValueChange={(v) => {
            setStatus(v as (typeof STATUSES)[number]);
            setOffset(0);
          }}
        >
          <Select.Trigger className="w-fit" data-testid="refill-review-status">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {STATUSES.map((s) => (
              <Select.Item key={s} value={s}>
                {t(`refillReminders.review.filters.${s}`)}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      </div>

      {isPending ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("labels.loading")}
          </Text>
        </div>
      ) : !reminders.length ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("refillReminders.review.empty")}
          </Text>
        </div>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("refillReminders.review.columns.due")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.review.columns.customer")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.review.columns.branch")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.review.columns.medicines")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.review.columns.status")}</Table.HeaderCell>
              <Table.HeaderCell />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {reminders.map((reminder) => (
              <Table.Row key={reminder.id} data-testid={`refill-reminder-${reminder.id}`}>
                <Table.Cell>{reminder.due_on}</Table.Cell>
                <Table.Cell>
                  <div className="flex flex-col py-1">
                    <Text size="small" leading="compact">
                      {reminder.greeting_name}
                    </Text>
                    <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                      {reminder.phone}
                    </Text>
                  </div>
                </Table.Cell>
                <Table.Cell>{reminder.location_name ?? reminder.location_external_id ?? "-"}</Table.Cell>
                <Table.Cell>
                  <div className="flex flex-col gap-y-1 py-1">
                    {reminder.items.map((item, i) => (
                      <div key={i} className="flex flex-col">
                        <Text size="small" leading="compact">
                          {item.item_names.join(" / ")}
                        </Text>
                        <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                          {t(
                            item.confidence === "repeat"
                              ? "refillReminders.review.cycleRepeat"
                              : item.confidence === "estimated"
                                ? "refillReminders.review.cycleEstimated"
                                : "refillReminders.review.cycleDefault",
                            { count: item.cycle_days, last: item.last_purchased_on }
                          )}
                        </Text>
                      </div>
                    ))}
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <div className="flex flex-col items-start gap-y-1 py-1">
                    <StatusBadge color={statusColor(reminder.status)}>
                      {t(`refillReminders.review.status.${reminder.status}`, reminder.status)}
                    </StatusBadge>
                    {reminder.sent_at && (
                      <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                        {t("refillReminders.review.sentAt", {
                          when: new Date(reminder.sent_at).toLocaleString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "numeric",
                            minute: "2-digit",
                          }),
                        })}
                      </Text>
                    )}
                    {reminder.provider_broadcast_id && (
                      <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                        {t("refillReminders.review.sentInBroadcast", { id: reminder.provider_broadcast_id })}
                      </Text>
                    )}
                  </div>
                </Table.Cell>
                <Table.Cell className="text-right">
                  {reminder.status === "review" && (
                    <Button
                      size="small"
                      variant="secondary"
                      isLoading={approve.isPending && approve.variables === reminder.id}
                      onClick={() => onApprove(reminder)}
                      data-testid={`refill-approve-${reminder.id}`}
                    >
                      {t("refillReminders.review.approve")}
                    </Button>
                  )}
                  {OPEN.includes(reminder.status) && (
                    <Button size="small" variant="transparent" onClick={() => onCancel(reminder)}>
                      {t("refillReminders.review.cancel")}
                    </Button>
                  )}
                  {reminder.status === "cancelled" && reminder.cancel_reason === "staff" && (
                    <Button
                      size="small"
                      variant="transparent"
                      isLoading={restore.isPending && restore.variables === reminder.id}
                      onClick={() => onRestore(reminder)}
                    >
                      {t("refillReminders.review.restore")}
                    </Button>
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}

      {count > PAGE_SIZE && (
        <div className="flex items-center justify-between px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            {t("refillReminders.items.range", { from: offset + 1, to: Math.min(offset + PAGE_SIZE, count), count })}
          </Text>
          <div className="flex gap-x-2">
            <Button size="small" variant="secondary" disabled={offset === 0} onClick={() => setOffset(offset - PAGE_SIZE)}>
              {t("general.prev")}
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={offset + PAGE_SIZE >= count}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              {t("general.next")}
            </Button>
          </div>
        </div>
      )}
    </Container>
  );
};
