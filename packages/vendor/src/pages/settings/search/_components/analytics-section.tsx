import { Badge, Button, Container, Heading, Table, Text, toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import {
  VendorSearchAnalyticsEntry,
  useReindexVendorSearch,
  useVendorSearchAnalytics,
} from "../_lib/use-vendor-search"

type AnalyticsSectionProps = {
  onCreateSynonymFromQuery: (query: string) => void
}

type QueryTableProps = {
  testId: string
  title: string
  empty: string
  entries: VendorSearchAnalyticsEntry[]
  isPending: boolean
  badgeColor: "green" | "orange" | "grey"
  action?: { label: string; onClick: (query: string) => void }
}

const QueryTable = ({
  testId,
  title,
  empty,
  entries,
  isPending,
  badgeColor,
  action,
}: QueryTableProps) => {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <div className="flex items-center justify-between">
        <Heading level="h3">{title}</Heading>
        <Badge size="2xsmall" color={badgeColor}>
          {entries.length}
        </Badge>
      </div>
      {isPending ? (
        <Text size="small" className="text-ui-fg-subtle">
          {t("searchSettings.loading")}
        </Text>
      ) : entries.length === 0 ? (
        <Text size="small" className="text-ui-fg-subtle">
          {empty}
        </Text>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("searchSettings.analytics.query")}</Table.HeaderCell>
              <Table.HeaderCell className="text-right">
                {t("searchSettings.analytics.count")}
              </Table.HeaderCell>
              {action && (
                <Table.HeaderCell className="text-right">{t("searchSettings.action")}</Table.HeaderCell>
              )}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {entries.map((entry) => (
              <Table.Row key={entry.query}>
                <Table.Cell>{entry.query}</Table.Cell>
                <Table.Cell className="text-right">{entry.count}</Table.Cell>
                {action && (
                  <Table.Cell className="text-right">
                    <Button
                      size="small"
                      variant="transparent"
                      onClick={() => action.onClick(entry.query)}
                    >
                      {action.label}
                    </Button>
                  </Table.Cell>
                )}
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </div>
  )
}

export const AnalyticsSection = ({ onCreateSynonymFromQuery }: AnalyticsSectionProps) => {
  const { t } = useTranslation()
  const { data, isPending, isError, isFetching, refetch } = useVendorSearchAnalytics(20, 30)
  const reindex = useReindexVendorSearch()

  const handleReindex = async () => {
    try {
      await reindex.mutateAsync()
      toast.success(t("searchSettings.analytics.reindexQueued"))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.analytics.reindexFailed"))
    }
  }

  return (
    <Container className="divide-y p-0" data-testid="search-analytics-section">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h1">{t("searchSettings.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("searchSettings.description")}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="small"
            variant="secondary"
            onClick={() => void refetch()}
            isLoading={isFetching && !isPending}
            data-testid="search-analytics-refresh-button"
          >
            {t("searchSettings.refresh")}
          </Button>
          <Button
            size="small"
            variant="primary"
            onClick={() => void handleReindex()}
            isLoading={reindex.isPending}
            data-testid="search-reindex-button"
          >
            {t("searchSettings.analytics.reindex")}
          </Button>
        </div>
      </div>

      {isError ? (
        <div className="flex items-center gap-2 px-6 py-4">
          <Text size="small" className="text-ui-fg-error">
            {t("searchSettings.loadFailed")}
          </Text>
          <Button size="small" variant="transparent" onClick={() => void refetch()}>
            {t("searchSettings.retry")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4 px-6 py-4">
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("searchSettings.analytics.window", { days: data?.window_days ?? 30 })}
          </Text>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <QueryTable
              testId="search-analytics-popular"
              title={t("searchSettings.analytics.popular")}
              empty={t("searchSettings.analytics.popularEmpty")}
              entries={data?.popular_queries ?? []}
              isPending={isPending}
              badgeColor="green"
            />
            <QueryTable
              testId="search-analytics-nohits"
              title={t("searchSettings.analytics.nohits")}
              empty={t("searchSettings.analytics.nohitsEmpty")}
              entries={data?.nohits_queries ?? []}
              isPending={isPending}
              badgeColor={(data?.nohits_queries.length ?? 0) > 0 ? "orange" : "grey"}
              action={{
                label: t("searchSettings.analytics.addSynonym"),
                onClick: onCreateSynonymFromQuery,
              }}
            />
          </div>
        </div>
      )}
    </Container>
  )
}
