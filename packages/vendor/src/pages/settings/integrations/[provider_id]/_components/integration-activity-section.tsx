import { Button, Container, Heading, StatusBadge, Table, Text } from "@medusajs/ui"
import {
  HttpTypes,
  IntegrationStockDrift,
  IntegrationSyncRunDTO,
  IntegrationSyncRunStatus,
  IntegrationSyncStream,
} from "@mercurjs/types"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useIntegrationSyncRuns } from "@hooks/api/integrations"
import { useDate } from "@hooks/use-date"

type IntegrationActivitySectionProps = {
  providerId: string
}

const statusColor = (status: IntegrationSyncRunStatus) =>
  status === IntegrationSyncRunStatus.SUCCESS
    ? "green"
    : status === IntegrationSyncRunStatus.FAILED
      ? "red"
      : "orange"

/** The largest stock differences a reconciliation found, behind a toggle. */
const DriftReport = ({ drifts }: { drifts: IntegrationStockDrift[] }) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex flex-col gap-y-2">
      <Button
        size="small"
        variant="transparent"
        className="self-start px-0"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        data-testid="integration-drift-toggle"
      >
        {t("integrations.detail.drifts.toggle", { count: drifts.length })}
      </Button>
      {open && (
        <Table data-testid="integration-drift-table">
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("integrations.detail.drifts.item")}</Table.HeaderCell>
              <Table.HeaderCell>{t("integrations.detail.drifts.sku")}</Table.HeaderCell>
              <Table.HeaderCell>{t("integrations.detail.drifts.branch")}</Table.HeaderCell>
              <Table.HeaderCell className="text-right">{t("integrations.detail.drifts.expected")}</Table.HeaderCell>
              <Table.HeaderCell className="text-right">{t("integrations.detail.drifts.actual")}</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {drifts.map((drift) => (
              <Table.Row key={`${drift.item_external_id}:${drift.location_name ?? ""}`}>
                <Table.Cell>{drift.item_name ?? drift.item_external_id}</Table.Cell>
                <Table.Cell>{drift.sku ?? "-"}</Table.Cell>
                <Table.Cell>{drift.location_name ?? "-"}</Table.Cell>
                <Table.Cell className="text-right">{drift.expected.toLocaleString()}</Table.Cell>
                <Table.Cell className="text-right">{drift.actual.toLocaleString()}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </div>
  )
}

export const IntegrationActivitySection = ({
  providerId,
}: IntegrationActivitySectionProps) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const { sync_runs, isPending, isError, error } = useIntegrationSyncRuns(providerId, {
    // Background (catalogue) runs: refresh until none is running.
    refetchInterval: (query) => {
      const data = query.state.data as HttpTypes.VendorIntegrationSyncRunListResponse | undefined
      return data?.sync_runs.some((run) => run.status === IntegrationSyncRunStatus.RUNNING)
        ? 3000
        : false
    },
  })

  if (isError) {
    throw error
  }

  const summary = (run: IntegrationSyncRunDTO) => {
    if (run.status === IntegrationSyncRunStatus.FAILED) {
      return run.error ?? ""
    }
    if (!run.counts) {
      return ""
    }
    const c = (key: string) => run.counts?.[key] ?? 0
    switch (run.stream) {
      case IntegrationSyncStream.ITEMS:
        return t("integrations.detail.countsItems", {
          found: c("found"),
          created: c("created"),
          updated: c("updated"),
          pages: c("pages"),
        })
      case IntegrationSyncStream.PRICES:
        return t("integrations.detail.countsPrices", {
          found: c("found"),
          matched: c("matched"),
          unmatched: c("unmatched"),
          changed: c("changed"),
        })
      case IntegrationSyncStream.STOCK:
        return t("integrations.detail.countsStock", {
          found: c("found"),
          created: c("created"),
          changed: c("changed"),
          zeroed: c("zeroed"),
        })
      case IntegrationSyncStream.INVENTORY:
        return t("integrations.detail.countsInventory", {
          created: c("created"),
          updated: c("updated"),
          failed: c("failed"),
        })
      case IntegrationSyncStream.RECONCILE:
        return t("integrations.detail.countsReconcile", {
          checked: c("checked"),
          drifted: c("drifted"),
          corrected: c("corrected"),
          failed: c("failed"),
        })
      case IntegrationSyncStream.PRODUCTS:
        return t("integrations.detail.countsProducts", {
          created: c("created"),
          updated: c("updated"),
          unpublished: c("unpublished"),
          failed: c("failed"),
        })
      case IntegrationSyncStream.SALES:
      case IntegrationSyncStream.SALES_RESYNC:
      case IntegrationSyncStream.SALES_BACKFILL:
        return t("integrations.detail.countsSales", {
          bills: c("bills"),
          created: c("created"),
          updated: c("updated"),
          days: c("days"),
        })
      default:
        return t("integrations.detail.counts", {
          found: c("found"),
          created: c("created"),
          updated: c("updated"),
          deactivated: c("deactivated"),
        })
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("integrations.detail.activity")}</Heading>
      </div>
      {!isPending && !sync_runs?.length && (
        <div className="px-6 py-6">
          <Text size="small" className="text-ui-fg-subtle">
            {t("integrations.detail.noActivity")}
          </Text>
        </div>
      )}
      {sync_runs?.map((run) => (
        <div key={run.id} className="flex flex-col gap-2 px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col">
              <Text size="small" weight="plus" leading="compact">
                {t(`integrations.detail.stream.${run.stream}`)} ·{" "}
                {t(`integrations.detail.trigger.${run.trigger}`)}
              </Text>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {summary(run)}
              </Text>
            </div>
            <div className="flex shrink-0 items-center gap-x-3">
              <Text size="xsmall" className="text-ui-fg-muted">
                {getFullDate({ date: run.started_at, includeTime: true })}
              </Text>
              <StatusBadge color={statusColor(run.status)}>
                {t(`integrations.detail.runStatus.${run.status}`)}
              </StatusBadge>
            </div>
          </div>
          {!!run.details?.drifts?.length && <DriftReport drifts={run.details.drifts} />}
        </div>
      ))}
    </Container>
  )
}
