import { Button, Container, Heading, StatusBadge, Text, toast, usePrompt } from "@medusajs/ui"
import {
  HttpTypes,
  IntegrationProviderDTO,
  IntegrationSyncRunStatus,
  IntegrationSyncStream,
} from "@mercurjs/types"
import { useTranslation } from "react-i18next"

import { Skeleton } from "@components/common/skeleton"

import { useIntegrationSalesSummary, useRunIntegrationSync } from "@hooks/api/integrations"
import { useDate } from "@hooks/use-date"

const STREAMS = [
  IntegrationSyncStream.SALES_BACKFILL,
  IntegrationSyncStream.SALES,
  IntegrationSyncStream.SALES_RESYNC,
]
const WINDOW_DAYS = 30
const REFRESH_MS = 15_000
const STAT_PLACEHOLDERS = 4

type Summary = HttpTypes.VendorIntegrationSalesSummaryResponse["summary"]

const isRunning = (summary: Summary | undefined) =>
  STREAMS.some(
    (stream) => summary?.last_runs?.[stream]?.status === IntegrationSyncRunStatus.RUNNING
  )

const runColor = (status: IntegrationSyncRunStatus) =>
  status === IntegrationSyncRunStatus.SUCCESS
    ? "green"
    : status === IntegrationSyncRunStatus.FAILED
      ? "red"
      : "orange"

const percent = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 1000) / 10 : 0

type IntegrationSalesSectionProps = {
  provider: IntegrationProviderDTO
}

/**
 * Settings → Integrations → provider: walk-in sales coverage (bills and how
 * many carry a reachable mobile, per branch) and the sales sync actions.
 * Counts only: no customer names, phone numbers or bills are shown (D-051).
 */
export const IntegrationSalesSection = ({ provider }: IntegrationSalesSectionProps) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const prompt = usePrompt()

  const { summary, isPending, isError, error } = useIntegrationSalesSummary(
    provider.id,
    { days: WINDOW_DAYS },
    {
      refetchInterval: (query) => {
        const data = query.state.data as HttpTypes.VendorIntegrationSalesSummaryResponse | undefined
        return isRunning(data?.summary) ? REFRESH_MS : false
      },
    }
  )
  const sync = useRunIntegrationSync(provider.id)

  if (isError) {
    throw error
  }

  const running = isRunning(summary)
  const backfilled =
    summary?.last_runs?.[IntegrationSyncStream.SALES_BACKFILL]?.status ===
      IntegrationSyncRunStatus.SUCCESS ||
    !!summary?.last_runs?.[IntegrationSyncStream.SALES]

  const handleLoadHistory = async () => {
    const confirmed = await prompt({
      title: t("integrations.detail.sales.confirmTitle"),
      description: t("integrations.detail.sales.confirmDescription", { title: provider.title }),
      confirmText: t("integrations.detail.sales.confirm"),
      cancelText: t("integrations.detail.sales.cancel"),
    })
    if (!confirmed) {
      return
    }
    await sync.mutateAsync(
      { stream: IntegrationSyncStream.SALES_BACKFILL },
      {
        onSuccess: () => toast.success(t("integrations.detail.toasts.salesHistoryStarted")),
        onError: (e) => toast.error(e.message),
      }
    )
  }

  const handleSync = async () => {
    await sync.mutateAsync(
      { stream: IntegrationSyncStream.SALES },
      {
        onSuccess: () => toast.success(t("integrations.detail.toasts.salesSyncStarted")),
        onError: (e) => toast.error(e.message),
      }
    )
  }

  const stats = summary
    ? [
        {
          label: t("integrations.detail.sales.stats.bills"),
          value: summary.bills,
          hint:
            summary.first_bill_date && summary.last_bill_date
              ? t("integrations.detail.sales.stats.billsHint", {
                  from: summary.first_bill_date,
                  to: summary.last_bill_date,
                })
              : undefined,
        },
        {
          label: t("integrations.detail.sales.stats.validPhone"),
          value: summary.valid_phone,
          hint: t("integrations.detail.sales.stats.validPhoneHint", {
            percent: percent(summary.valid_phone, summary.bills),
          }),
        },
        { label: t("integrations.detail.sales.stats.invalidPhone"), value: summary.invalid_phone },
        { label: t("integrations.detail.sales.stats.blankPhone"), value: summary.blank_phone },
      ]
    : []

  return (
    <Container className="divide-y p-0" aria-busy={isPending} data-testid="integration-sales-section">
      <div className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-y-1">
          <Heading level="h2">{t("integrations.detail.sales.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("integrations.detail.sales.hint", { title: provider.title })}
          </Text>
          {!isPending && !backfilled && (
            <Text size="xsmall" className="text-ui-fg-muted">
              {t("integrations.detail.sales.offPeakHint")}
            </Text>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            size="small"
            variant="secondary"
            onClick={handleLoadHistory}
            disabled={isPending || running || sync.isPending}
            title={t("integrations.detail.sales.loadHistoryHint")}
            data-testid="integration-sales-load-history"
          >
            {t("integrations.detail.sales.loadHistory")}
          </Button>
          <Button
            size="small"
            variant="secondary"
            onClick={handleSync}
            isLoading={sync.isPending || running}
            disabled={isPending || running || !backfilled}
            title={t("integrations.detail.sales.syncNowHint")}
            data-testid="integration-sales-sync"
          >
            {t("integrations.detail.sales.syncNow")}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-y-1 px-6 py-3">
        {isPending &&
          STREAMS.map((stream) => <Skeleton key={stream} className="h-5 w-64" />)}
        {!isPending &&
          STREAMS.map((stream) => {
            const run = summary?.last_runs?.[stream]
            const name = t(`integrations.detail.stream.${stream}`)
            return (
              <div key={stream} className="flex items-center justify-between gap-x-3">
                <Text size="small" className="text-ui-fg-subtle">
                  {run
                    ? t("integrations.detail.sales.lastRun", {
                        stream: name,
                        status: t(`integrations.detail.runStatus.${run.status}`),
                        date: getFullDate({ date: run.started_at, includeTime: true }),
                      })
                    : t("integrations.detail.sales.neverRun", { stream: name })}
                  {run?.error ? ` · ${run.error}` : ""}
                </Text>
                {run && (
                  <StatusBadge color={runColor(run.status)}>
                    {t(`integrations.detail.runStatus.${run.status}`)}
                  </StatusBadge>
                )}
              </div>
            )
          })}
      </div>

      {isPending ? (
        <div
          className="grid grid-cols-1 gap-3 px-6 py-4 sm:grid-cols-2 lg:grid-cols-4"
          data-testid="integration-sales-loading"
        >
          {Array.from({ length: STAT_PLACEHOLDERS }, (_, i) => (
            <Skeleton key={i} className="h-[76px] w-full rounded-lg" />
          ))}
        </div>
      ) : !summary?.bills ? (
        <div className="px-6 py-6">
          <Text size="small" className="text-ui-fg-subtle">
            {t("integrations.detail.sales.empty")}
          </Text>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-y-3 px-6 py-4">
            <Text size="xsmall" className="text-ui-fg-muted">
              {t("integrations.detail.sales.window", { days: summary.days })}
            </Text>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map((stat) => (
                <div key={stat.label} className="bg-ui-bg-subtle rounded-lg px-4 py-3">
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {stat.label}
                  </Text>
                  <Text size="large" weight="plus">
                    {stat.value.toLocaleString()}
                  </Text>
                  {stat.hint && (
                    <Text size="xsmall" className="text-ui-fg-muted">
                      {stat.hint}
                    </Text>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-y-1 px-6 py-4">
            <Text size="small" weight="plus">
              {t("integrations.detail.sales.byLocation")}
            </Text>
            {summary.by_location.map((row) => (
              <div key={row.location_external_id} className="flex justify-between gap-x-3">
                <Text size="small" className="text-ui-fg-subtle truncate">
                  {row.location_name ??
                    t("integrations.detail.sales.unknownLocation", { id: row.location_external_id })}
                </Text>
                <Text size="small">
                  {t("integrations.detail.sales.byLocationRow", {
                    bills: row.bills.toLocaleString(),
                    percent: percent(row.valid_phone, row.bills),
                  })}
                </Text>
              </div>
            ))}
          </div>
        </>
      )}
    </Container>
  )
}
