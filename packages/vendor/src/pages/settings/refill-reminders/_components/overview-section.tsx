import { Button, Container, Heading, StatusBadge, Text, toast } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { useDate } from "@hooks/use-date";

import { useComputeRefillReminders, useRefillOverview } from "../_lib/use-refill-reminders";

/** Whether reminders are on, what's waiting, and the last calculation. Counts only. */
export const OverviewSection = () => {
  const { t } = useTranslation();
  const { getRelativeDate } = useDate();
  const { data, isPending, isError, error } = useRefillOverview();
  const compute = useComputeRefillReminders();

  if (isError) {
    throw error;
  }

  const toReview =
    (data?.reminders.dry_run ?? 0) + (data?.reminders.review ?? 0) + (data?.reminders.pending ?? 0);
  const stats = data
    ? [
        {
          label: t("refillReminders.overview.chronicItems"),
          value: t("refillReminders.overview.activeOf", { active: data.active_chronic_items, total: data.chronic_items }),
        },
        { label: t("refillReminders.overview.schedules"), value: String(data.schedules) },
        { label: t("refillReminders.overview.dueSoon"), value: String(data.due_within_7_days) },
        { label: t("refillReminders.overview.toReview"), value: String(toReview) },
      ]
    : [];

  const run = () =>
    compute.mutate(undefined, {
      onSuccess: (result) => {
        if (result.skipped) {
          toast.warning(t(`refillReminders.overview.skipped.${result.skipped}`));
        } else {
          toast.success(t("refillReminders.overview.computed", result));
        }
      },
      onError: (e: Error) => toast.error(e.message),
    });

  const skipped = Object.entries(data?.last_run?.skipped_by_reason ?? {});

  return (
    <Container className="divide-y p-0" data-testid="refill-overview-section">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Heading level="h2">{t("refillReminders.overview.header")}</Heading>
            {data && (
              <StatusBadge color={data.is_enabled ? "green" : "grey"}>
                {data.is_enabled ? t("refillReminders.overview.on") : t("refillReminders.overview.off")}
              </StatusBadge>
            )}
            {data?.is_enabled && data.dry_run && (
              <StatusBadge color="orange">{t("refillReminders.overview.dryRun")}</StatusBadge>
            )}
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {t("refillReminders.overview.hint")}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          disabled={!data?.is_enabled}
          isLoading={compute.isPending}
          onClick={run}
          data-testid="refill-compute"
        >
          {t("refillReminders.overview.calculate")}
        </Button>
      </div>

      {isPending ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("labels.loading")}
          </Text>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 px-6 py-4 md:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col gap-y-1">
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {stat.label}
                </Text>
                <Text size="large" weight="plus">
                  {stat.value}
                </Text>
              </div>
            ))}
          </div>
          <div className="px-6 py-4">
            <Text size="small" className="text-ui-fg-subtle">
              {data?.last_run
                ? t("refillReminders.overview.lastRun", {
                    when: getRelativeDate(data.last_run.at),
                    created: data.last_run.created,
                    cancelled: data.last_run.cancelled,
                  })
                : t("refillReminders.overview.neverRun")}
              {skipped.length > 0 &&
                ` ${t("refillReminders.overview.skippedList", {
                  list: skipped
                    .map(([reason, count]) => `${t(`refillReminders.overview.reasons.${reason}`, reason)} ${count}`)
                    .join(", "),
                })}`}
            </Text>
          </div>
        </>
      )}
    </Container>
  );
};
