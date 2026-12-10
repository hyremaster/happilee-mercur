import { useState } from "react"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Switch,
  Table,
  Text,
  toast,
} from "@medusajs/ui"

import {
  useDeleteVendorSearchOverride,
  useUpsertVendorSearchOverride,
  useVendorSearchOverrides,
} from "../_lib/use-vendor-search"

const parseIdList = (raw: string): string[] =>
  raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

export const OverridesSection = () => {
  const { data, isPending } = useVendorSearchOverrides()
  const upsert = useUpsertVendorSearchOverride()
  const remove = useDeleteVendorSearchOverride()

  const [name, setName] = useState("")
  const [query, setQuery] = useState("")
  const [matchType, setMatchType] = useState<"exact" | "contains">("contains")
  const [pinnedInput, setPinnedInput] = useState("")
  const [hiddenInput, setHiddenInput] = useState("")
  const [filterBy, setFilterBy] = useState("")
  const [isActive, setIsActive] = useState(true)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const cleanQuery = query.trim()
    const pinned = parseIdList(pinnedInput)
    const hidden = parseIdList(hiddenInput)
    const cleanFilter = filterBy.trim() || null

    if (!cleanName || !cleanQuery) {
      toast.error("Please enter both a rule name and target search query.")
      return
    }
    if (!pinned.length && !hidden.length && !cleanFilter) {
      toast.error("Provide at least one pinned product ID, hidden product ID, or filter.")
      return
    }

    try {
      await upsert.mutateAsync({
        name: cleanName,
        query: cleanQuery,
        match_type: matchType,
        pinned_product_ids: pinned,
        hidden_product_ids: hidden,
        filter_by: cleanFilter,
        is_active: isActive,
      })
      toast.success(`Saved pinning rule "${cleanName}".`)
      setName("")
      setQuery("")
      setMatchType("contains")
      setPinnedInput("")
      setHiddenInput("")
      setFilterBy("")
      setIsActive(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save pinning rule.")
    }
  }

  const handleDelete = async (id: string, ruleName: string) => {
    try {
      await remove.mutateAsync(id)
      toast.success(`Deleted pinning rule "${ruleName}".`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete pinning rule.")
    }
  }

  const overrides = data?.overrides ?? []

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Pinning &amp; Merchandising Rules</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Pin promoted products to top positions or hide specific products when shoppers
          search a target phrase.
        </Text>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 px-6 py-4 md:grid-cols-12">
        <div className="flex flex-col gap-1.5 md:col-span-4">
          <Label htmlFor="ovr-name" size="xsmall" weight="plus">
            Rule name
          </Label>
          <Input
            id="ovr-name"
            size="small"
            placeholder="e.g. promote_sunscreen"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-5">
          <Label htmlFor="ovr-query" size="xsmall" weight="plus">
            Search query
          </Label>
          <Input
            id="ovr-query"
            size="small"
            placeholder="e.g. sunscreen"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-3">
          <Label htmlFor="ovr-match" size="xsmall" weight="plus">
            Match type
          </Label>
          <Select
            value={matchType}
            onValueChange={(v) => setMatchType(v === "exact" ? "exact" : "contains")}
          >
            <Select.Trigger id="ovr-match" size="small">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="contains">Contains</Select.Item>
              <Select.Item value="exact">Exact</Select.Item>
            </Select.Content>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-5">
          <Label htmlFor="ovr-pinned" size="xsmall" weight="plus">
            Pinned product IDs (in order, comma-separated)
          </Label>
          <Input
            id="ovr-pinned"
            size="small"
            placeholder="prod_01..., prod_02..."
            value={pinnedInput}
            onChange={(e) => setPinnedInput(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-4">
          <Label htmlFor="ovr-hidden" size="xsmall" weight="plus">
            Hidden product IDs (optional)
          </Label>
          <Input
            id="ovr-hidden"
            size="small"
            placeholder="prod_03..."
            value={hiddenInput}
            onChange={(e) => setHiddenInput(e.target.value)}
          />
        </div>

        <div className="flex items-end justify-between gap-2 md:col-span-3">
          <div className="flex items-center gap-2 pb-1.5">
            <Switch
              id="ovr-active"
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(Boolean(checked))}
            />
            <Label htmlFor="ovr-active" size="xsmall">
              Active
            </Label>
          </div>
          <Button size="small" type="submit" isLoading={upsert.isPending}>
            Save rule
          </Button>
        </div>
      </form>

      <div className="px-6 py-4">
        {isPending ? (
          <Text size="small" className="text-ui-fg-subtle">
            Loading pinning rules…
          </Text>
        ) : overrides.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            No pinning rules configured yet.
          </Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Rule</Table.HeaderCell>
                <Table.HeaderCell>Query</Table.HeaderCell>
                <Table.HeaderCell>Pinned IDs</Table.HeaderCell>
                <Table.HeaderCell>Hidden IDs</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Action</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {overrides.map((ovr) => (
                <Table.Row key={ovr.id}>
                  <Table.Cell className="font-mono text-xs">{ovr.name}</Table.Cell>
                  <Table.Cell>
                    <span>{ovr.query}</span>{" "}
                    <Badge size="2xsmall" color="grey">
                      {ovr.match_type}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="font-mono text-xs">
                    {ovr.pinned_product_ids.length
                      ? ovr.pinned_product_ids.join(", ")
                      : "—"}
                  </Table.Cell>
                  <Table.Cell className="font-mono text-xs">
                    {ovr.hidden_product_ids.length
                      ? ovr.hidden_product_ids.join(", ")
                      : "—"}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={ovr.is_active ? "green" : "grey"}>
                      {ovr.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <Button
                      size="small"
                      variant="transparent"
                      onClick={() => void handleDelete(ovr.id, ovr.name)}
                      disabled={remove.isPending}
                    >
                      Delete
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </div>
    </Container>
  )
}
