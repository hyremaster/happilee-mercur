import { Badge, Button, Container, Heading, Table, Text, toast } from "@medusajs/ui"

import {
  useReindexVendorSearch,
  useVendorSearchAnalytics,
} from "../_lib/use-vendor-search"

type AnalyticsSectionProps = {
  onCreateSynonymFromQuery: (query: string) => void
}

export const AnalyticsSection = ({
  onCreateSynonymFromQuery,
}: AnalyticsSectionProps) => {
  const { data, isPending, isError, refetch } = useVendorSearchAnalytics(20)
  const reindex = useReindexVendorSearch()

  const handleReindex = async () => {
    try {
      const result = await reindex.mutateAsync()
      if (result.skipped_reason) {
        toast.warning(result.skipped_reason)
        return
      }
      toast.success(
        `Indexed ${result.indexed_products} products, ${result.indexed_stock_rows} branch stock rows, and ${result.indexed_entities} brand/category suggestions.`
      )
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to re-index store search."
      )
    }
  }

  const popular = data?.popular_queries ?? []
  const nohits = data?.nohits_queries ?? []

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h1">Storefront Search</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Monitor popular &amp; zero-result searches, manage synonyms, and pin promoted
            products for specific search terms.
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="small"
            variant="secondary"
            onClick={() => void refetch()}
            disabled={isPending}
          >
            Refresh
          </Button>
          <Button
            size="small"
            variant="primary"
            onClick={() => void handleReindex()}
            isLoading={reindex.isPending}
          >
            Re-index store search
          </Button>
        </div>
      </div>

      {isError ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-error">
            Could not load search analytics. Ensure Typesense is running and configured.
          </Text>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 px-6 py-4 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Heading level="h2" className="text-sm font-medium">
                Popular searches
              </Heading>
              <Badge size="2xsmall" color="green">
                {popular.length}
              </Badge>
            </div>
            {isPending ? (
              <Text size="small" className="text-ui-fg-subtle">
                Loading…
              </Text>
            ) : popular.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">
                No popular search queries recorded yet.
              </Text>
            ) : (
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>Query</Table.HeaderCell>
                    <Table.HeaderCell className="text-right">Count</Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {popular.map((entry) => (
                    <Table.Row key={`pop-${entry.query}`}>
                      <Table.Cell>{entry.query}</Table.Cell>
                      <Table.Cell className="text-right">{entry.count}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Heading level="h2" className="text-sm font-medium">
                Zero-result searches
              </Heading>
              <Badge size="2xsmall" color={nohits.length > 0 ? "orange" : "grey"}>
                {nohits.length}
              </Badge>
            </div>
            {isPending ? (
              <Text size="small" className="text-ui-fg-subtle">
                Loading…
              </Text>
            ) : nohits.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">
                No zero-result queries recorded yet.
              </Text>
            ) : (
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>Query</Table.HeaderCell>
                    <Table.HeaderCell className="text-right">Count</Table.HeaderCell>
                    <Table.HeaderCell className="text-right">Action</Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {nohits.map((entry) => (
                    <Table.Row key={`nohit-${entry.query}`}>
                      <Table.Cell>{entry.query}</Table.Cell>
                      <Table.Cell className="text-right">{entry.count}</Table.Cell>
                      <Table.Cell className="text-right">
                        <Button
                          size="small"
                          variant="transparent"
                          onClick={() => onCreateSynonymFromQuery(entry.query)}
                        >
                          Add synonym
                        </Button>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            )}
          </div>
        </div>
      )}
    </Container>
  )
}
