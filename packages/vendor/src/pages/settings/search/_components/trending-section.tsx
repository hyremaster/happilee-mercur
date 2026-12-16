import { zodResolver } from "@hookform/resolvers/zod"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"

import { Form } from "@components/common/form"

import {
  VendorTrendingCandidate,
  VendorTrendingMode,
  VendorTrendingTerm,
  useDeleteVendorTrendingTerm,
  useUpdateVendorTrendingTerm,
  useUpsertVendorTrendingTerm,
  useVendorSearchTrending,
} from "../_lib/use-vendor-search"

const TermSchema = zod.object({
  label: zod.string().trim().min(2).max(40),
})

type TermValues = zod.infer<typeof TermSchema>

type StateKey = "none" | "hidden" | "sensitive" | "too_few_shoppers" | "too_few_days"

const EXCLUSION_COLOR: Record<StateKey, "green" | "grey" | "orange" | "red"> = {
  none: "green",
  hidden: "grey",
  sensitive: "red",
  too_few_shoppers: "orange",
  too_few_days: "orange",
}

const testKey = (key: string) => key.replace(/[^a-z0-9]+/g, "-")

/** `suggestions`: top searches the vendor can pin in one click. */
export const TrendingSection = ({ suggestions = [] }: { suggestions?: string[] }) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { data, isPending, isError, refetch } = useVendorSearchTrending()
  const upsert = useUpsertVendorTrendingTerm()
  const update = useUpdateVendorTrendingTerm()
  const remove = useDeleteVendorTrendingTerm()
  const busy = upsert.isPending || update.isPending || remove.isPending

  const form = useForm<TermValues>({
    defaultValues: { label: "" },
    resolver: zodResolver(TermSchema),
  })

  const save = async (label: string, mode: VendorTrendingMode) => {
    try {
      await upsert.mutateAsync({ label, mode })
      toast.success(t("searchSettings.trending.saved", { label }))
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.trending.saveFailed"))
      return false
    }
  }

  const submitAs = (mode: VendorTrendingMode) =>
    form.handleSubmit(async (values) => {
      if (await save(values.label, mode)) {
        form.reset({ label: "" })
      }
    })

  const move = async (list: VendorTrendingTerm[], index: number, by: -1 | 1) => {
    const order = [...list]
    const [term] = order.splice(index, 1)
    if (!term || index + by < 0 || index + by > list.length - 1) return
    order.splice(index + by, 0, term)
    try {
      // Number the whole list so equal or gapped ranks can't tie.
      await Promise.all(
        order
          .map((item, rank) => ({ item, rank }))
          .filter(({ item, rank }) => item.rank !== rank)
          .map(({ item, rank }) => update.mutateAsync({ id: item.id, rank }))
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.trending.saveFailed"))
    }
  }

  const handleRemove = async (term: VendorTrendingTerm) => {
    const confirmed = await prompt({
      title: t("general.areYouSure"),
      description: t("searchSettings.trending.removeWarning", { label: term.label }),
      confirmText: t("searchSettings.trending.remove"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(term.id)
      toast.success(t("searchSettings.trending.removed", { label: term.label }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.trending.removeFailed"))
    }
  }

  const pinned = data?.pinned ?? []
  const hidden = data?.hidden ?? []
  const candidates = data?.candidates ?? []
  const pinnedKeys = new Set(pinned.map((p) => p.term_key))
  const taken = new Set([...pinned, ...hidden].map((p) => p.label.trim().toLowerCase()))
  const suggestionChips = suggestions
    .filter((label) => label.length >= 2 && label.length <= 40 && !taken.has(label.toLowerCase()))
    .slice(0, 5)

  const stateOf = (c: VendorTrendingCandidate): StateKey =>
    pinnedKeys.has(c.term_key) ? "none" : (c.excluded ?? "none")

  const stateLabel: Record<StateKey, string> = {
    none: t("searchSettings.trending.excluded.none"),
    hidden: t("searchSettings.trending.excluded.hidden"),
    sensitive: t("searchSettings.trending.excluded.sensitive"),
    too_few_shoppers: t("searchSettings.trending.excluded.too_few_shoppers"),
    too_few_days: t("searchSettings.trending.excluded.too_few_days"),
  }

  return (
    <Container className="divide-y p-0" data-testid="search-trending-section">
      <div className="flex flex-col gap-1 px-6 py-4">
        <Heading level="h2">{t("searchSettings.trending.title")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("searchSettings.trending.description")}
        </Text>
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
      ) : isPending ? (
        <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
          {t("searchSettings.loading")}
        </Text>
      ) : (
        <>
          <div className="flex flex-col gap-2 px-6 py-4" data-testid="search-trending-preview">
            <Heading level="h3">{t("searchSettings.trending.preview")}</Heading>
            {data && data.trending.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {data.trending.map((label) => (
                  <Badge key={label} size="small" color="blue">
                    {label}
                  </Badge>
                ))}
              </div>
            ) : (
              <Text size="small" className="text-ui-fg-subtle">
                {t("searchSettings.trending.previewEmpty")}
              </Text>
            )}
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("searchSettings.trending.rule", {
                shoppers: data?.min_shoppers ?? 3,
                days: data?.min_days ?? 2,
                window: data?.window_days ?? 14,
              })}
            </Text>
          </div>

          <Form {...form}>
            <form
              onSubmit={submitAs("pinned")}
              className="flex flex-wrap items-end gap-2 px-6 py-4"
              data-testid="search-trending-form"
            >
              <Form.Field
                control={form.control}
                name="label"
                render={({ field }) => (
                  <Form.Item className="min-w-[240px] flex-1">
                    <Form.Label tooltip={t("searchSettings.trending.labelHint")}>
                      {t("searchSettings.trending.add")}
                    </Form.Label>
                    <Form.Control>
                      <Input
                        size="small"
                        placeholder="Sunscreen"
                        data-testid="search-trending-label-input"
                        {...field}
                      />
                    </Form.Control>
                    {form.formState.errors.label ? (
                      <Text size="xsmall" className="text-ui-fg-error">
                        {t("searchSettings.trending.errors.label")}
                      </Text>
                    ) : null}
                  </Form.Item>
                )}
              />
              <Button
                size="small"
                type="submit"
                isLoading={upsert.isPending}
                data-testid="search-trending-pin-button"
              >
                {t("searchSettings.trending.pin")}
              </Button>
              <Button
                size="small"
                variant="secondary"
                type="button"
                onClick={() => void submitAs("hidden")()}
                disabled={upsert.isPending}
                data-testid="search-trending-hide-button"
              >
                {t("searchSettings.trending.hide")}
              </Button>
            </form>
          </Form>

          {suggestionChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-6 py-3" data-testid="search-trending-suggestions">
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("searchSettings.trending.suggest")}
              </Text>
              {suggestionChips.map((label) => (
                <Button key={label} size="small" variant="secondary" disabled={upsert.isPending} onClick={() => void save(label, "pinned")}>
                  + {label}
                </Button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 px-6 py-4 md:grid-cols-2">
            <div className="flex flex-col gap-2" data-testid="search-trending-pinned">
              <Heading level="h3">{t("searchSettings.trending.pinned")}</Heading>
              {pinned.length === 0 ? (
                <Text size="small" className="text-ui-fg-subtle">
                  {t("searchSettings.trending.pinnedEmpty")}
                </Text>
              ) : (
                <Table>
                  <Table.Body>
                    {pinned.map((term, i) => (
                      <Table.Row
                        key={term.id}
                        data-testid={`search-trending-pinned-${testKey(term.term_key)}`}
                      >
                        <Table.Cell>{term.label}</Table.Cell>
                        <Table.Cell className="text-right">
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={busy || i === 0}
                            onClick={() => void move(pinned, i, -1)}
                            aria-label={t("searchSettings.trending.moveUp")}
                          >
                            ↑
                          </Button>
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={busy || i === pinned.length - 1}
                            onClick={() => void move(pinned, i, 1)}
                            aria-label={t("searchSettings.trending.moveDown")}
                          >
                            ↓
                          </Button>
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={busy}
                            onClick={() => void handleRemove(term)}
                            data-testid={`search-trending-remove-${testKey(term.term_key)}`}
                          >
                            {t("searchSettings.trending.remove")}
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              )}
            </div>

            <div className="flex flex-col gap-2" data-testid="search-trending-hidden">
              <Heading level="h3">{t("searchSettings.trending.hidden")}</Heading>
              {hidden.length === 0 ? (
                <Text size="small" className="text-ui-fg-subtle">
                  {t("searchSettings.trending.hiddenEmpty")}
                </Text>
              ) : (
                <Table>
                  <Table.Body>
                    {hidden.map((term) => (
                      <Table.Row
                        key={term.id}
                        data-testid={`search-trending-hidden-${testKey(term.term_key)}`}
                      >
                        <Table.Cell>{term.label}</Table.Cell>
                        <Table.Cell className="text-right">
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={busy}
                            onClick={() => void handleRemove(term)}
                            data-testid={`search-trending-unhide-${testKey(term.term_key)}`}
                          >
                            {t("searchSettings.trending.unhide")}
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 px-6 py-4" data-testid="search-trending-automatic">
            <Heading level="h3">{t("searchSettings.trending.automatic")}</Heading>
            {candidates.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">
                {t("searchSettings.trending.automaticEmpty")}
              </Text>
            ) : (
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>{t("searchSettings.trending.label")}</Table.HeaderCell>
                    <Table.HeaderCell className="text-right">
                      {t("searchSettings.trending.shoppers")}
                    </Table.HeaderCell>
                    <Table.HeaderCell className="text-right">
                      {t("searchSettings.trending.days")}
                    </Table.HeaderCell>
                    <Table.HeaderCell className="text-right">
                      {t("searchSettings.trending.score")}
                    </Table.HeaderCell>
                    <Table.HeaderCell>{t("searchSettings.trending.state")}</Table.HeaderCell>
                    <Table.HeaderCell className="text-right">{t("searchSettings.action")}</Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {candidates.map((c) => {
                    const state = stateOf(c)
                    return (
                      <Table.Row
                        key={c.term_key}
                        data-testid={`search-trending-candidate-${testKey(c.term_key)}`}
                      >
                        <Table.Cell>{c.label}</Table.Cell>
                        <Table.Cell className="text-right">{c.shoppers}</Table.Cell>
                        <Table.Cell className="text-right">{c.days}</Table.Cell>
                        <Table.Cell className="text-right">{c.score}</Table.Cell>
                        <Table.Cell>
                          <Badge size="2xsmall" color={EXCLUSION_COLOR[state]}>
                            {stateLabel[state]}
                          </Badge>
                        </Table.Cell>
                        <Table.Cell className="text-right">
                          {c.excluded !== "hidden" && !pinnedKeys.has(c.term_key) && (
                            <>
                              <Button
                                size="small"
                                variant="transparent"
                                disabled={busy}
                                onClick={() => void save(c.label, "pinned")}
                              >
                                {t("searchSettings.trending.pin")}
                              </Button>
                              <Button
                                size="small"
                                variant="transparent"
                                disabled={busy}
                                onClick={() => void save(c.label, "hidden")}
                              >
                                {t("searchSettings.trending.hide")}
                              </Button>
                            </>
                          )}
                        </Table.Cell>
                      </Table.Row>
                    )
                  })}
                </Table.Body>
              </Table>
            )}
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("searchSettings.trending.sensitiveHint")}
            </Text>
          </div>
        </>
      )}
    </Container>
  )
}
