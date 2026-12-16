import { ArrowDownMini, ArrowUpMini, MagnifyingGlass, Plus } from "@medusajs/icons"
import { Badge, Button, Container, Heading, IconButton, Input, Label, Text, clx, toast } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"

import { fetchQuery } from "@lib/client"

import {
  isEmptyRule,
  movePin,
  ruleLimitError,
  ruleNameFor,
  toggleHide,
  togglePin,
  type RuleProducts,
} from "../_lib/search-logic"
import {
  useDeleteVendorSearchOverride,
  useUpsertVendorSearchOverride,
  useVendorSearchOverrides,
  useVendorSearchTry,
  type VendorTryProduct,
} from "../_lib/use-vendor-search"

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")

type TryTabProps = {
  query: string
  onQueryChange: (q: string) => void
  onAddWord: (term: string) => void
}

/**
 * Run a search as shoppers get it, then pin, hide or reorder its products.
 * Each change saves straight away.
 */
export const TryTab = ({ query, onQueryChange, onAddWord }: TryTabProps) => {
  const { t } = useTranslation()
  const inputId = useId()
  const [draft, setDraft] = useState(query)
  const [matchType, setMatchType] = useState<"exact" | "contains">("exact")
  useEffect(() => setDraft(query), [query])

  const { data, isFetching, isError, refetch } = useVendorSearchTry(query)
  const { data: overridesData } = useVendorSearchOverrides()
  const upsert = useUpsertVendorSearchOverride()
  const remove = useDeleteVendorSearchOverride()
  const busy = upsert.isPending || remove.isPending

  const own = data?.rules.find((r) => norm(r.query) === norm(query)) ?? null
  const others = (data?.rules ?? []).filter((r) => r !== own)
  const rule: RuleProducts = { pinned: own?.pinned_product_ids ?? [], hidden: own?.hidden_product_ids ?? [] }
  const effectiveMatch = own?.match_type ?? matchType

  const save = (next: RuleProducts, match = effectiveMatch) => {
    const limit = ruleLimitError(next)
    if (limit) {
      toast.error(t(`searchSettings.try.errors.${limit}`))
      return
    }
    const onError = (e: Error) => toast.error(e.message || t("searchSettings.try.saveFailed"))
    if (isEmptyRule(next)) {
      if (own) remove.mutate(own.id, { onSuccess: () => toast.success(t("searchSettings.try.removed")), onError })
      return
    }
    upsert.mutate(
      {
        name: own?.name ?? ruleNameFor(query),
        query: own?.query ?? query.trim(),
        match_type: match,
        pinned_product_ids: next.pinned,
        hidden_product_ids: next.hidden,
        is_active: true,
      },
      { onSuccess: () => toast.success(t("searchSettings.try.saved")), onError }
    )
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (draft.trim()) onQueryChange(draft.trim())
  }

  const changed = (overridesData?.overrides ?? []).filter((o) => o.is_active)

  return (
    <div className="flex flex-col gap-4" data-testid="search-try">
      <Container className="flex flex-col gap-2 px-4 py-4">
        <form className="flex flex-col gap-2" onSubmit={submit}>
          <Label size="small" weight="plus" htmlFor={inputId}>
            {t("searchSettings.try.label")}
          </Label>
          <div className="flex flex-wrap gap-2">
            <div className="min-w-[240px] flex-1">
              <Input id={inputId} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("searchSettings.try.placeholder")} maxLength={120} data-testid="search-try-input" />
            </div>
            <Button type="submit" size="small" variant="primary" isLoading={isFetching} data-testid="search-try-run">
              <MagnifyingGlass />
              {t("searchSettings.try.run")}
            </Button>
          </div>
        </form>
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("searchSettings.try.hint")}
        </Text>
      </Container>

      {!query ? (
        <Text size="small" className="text-ui-fg-subtle">
          {t("searchSettings.try.start")}
        </Text>
      ) : isError ? (
        <Container className="flex items-center gap-2 px-6 py-4">
          <Text size="small" className="text-ui-fg-error">
            {t("searchSettings.loadFailed")}
          </Text>
          <Button size="small" variant="transparent" onClick={() => void refetch()}>
            {t("searchSettings.retry")}
          </Button>
        </Container>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Container className="divide-y p-0" data-testid="search-try-results">
            <div className="flex items-baseline justify-between gap-2 px-4 py-3">
              <Heading level="h2">{t("searchSettings.try.results", { query })}</Heading>
              {data && (
                <Text size="xsmall" className="text-ui-fg-subtle shrink-0">
                  {t("searchSettings.try.count", { count: data.count })}
                </Text>
              )}
            </div>
            {data?.engine === "postgres_fallback" && (
              <Text size="xsmall" className="text-ui-tag-orange-text px-4 py-2">
                {t("searchSettings.try.degraded")}
              </Text>
            )}
            {data && data.results.length === 0 && data.hidden.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle px-4 py-3">
                {t("searchSettings.try.noResults")}
              </Text>
            ) : (
              <ol className="m-0 flex list-none flex-col gap-1 p-2">
                {(data?.results ?? []).map((p, index) => (
                  <ResultRow
                    key={p.id}
                    product={p}
                    position={String(index + 1)}
                    state={rule.pinned.includes(p.id) ? "pinned" : "found"}
                    busy={busy}
                    canMoveUp={rule.pinned.indexOf(p.id) > 0}
                    canMoveDown={rule.pinned.includes(p.id) && rule.pinned.indexOf(p.id) < rule.pinned.length - 1}
                    onPin={() => save(togglePin(rule, p.id))}
                    onHide={() => save(toggleHide(rule, p.id))}
                    onMove={(d) => save(movePin(rule, p.id, d))}
                  />
                ))}
                {(data?.hidden ?? []).map((p) => (
                  <ResultRow
                    key={p.id}
                    product={p}
                    position="–"
                    state="hidden"
                    busy={busy}
                    canMoveUp={false}
                    canMoveDown={false}
                    onPin={() => save(togglePin(rule, p.id))}
                    onHide={() => save(toggleHide(rule, p.id))}
                    onMove={() => undefined}
                  />
                ))}
              </ol>
            )}
            <AddMissing exclude={[...rule.pinned, ...rule.hidden, ...(data?.results ?? []).map((r) => r.id)]} onAdd={(id) => save(togglePin(rule, id))} busy={busy} />
          </Container>

          <Container className="flex flex-col gap-4 px-4 py-4" data-testid="search-try-rule">
            <div>
              <Heading level="h2">{t("searchSettings.try.yourChanges")}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                {own
                  ? t("searchSettings.try.summary", { pinned: rule.pinned.length, hidden: rule.hidden.length, query })
                  : t("searchSettings.try.none")}
              </Text>
              {others.map((r) => (
                <Text key={r.id} size="xsmall" className="text-ui-fg-subtle mt-1">
                  {t("searchSettings.try.alsoApplies", { query: r.query })}
                </Text>
              ))}
            </div>
            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="txt-compact-small-plus mb-1">{t("searchSettings.try.applyWhen")}</legend>
              {(["exact", "contains"] as const).map((m) => {
                const on = effectiveMatch === m
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    disabled={busy}
                    onClick={() => (own ? save(rule, m) : setMatchType(m))}
                    className={clx(
                      "flex flex-col rounded-lg border px-3 py-2 text-left outline-none focus-visible:shadow-borders-focus disabled:opacity-60",
                      on ? "border-ui-border-interactive shadow-borders-interactive-with-active" : "border-ui-border-base hover:bg-ui-bg-base-hover"
                    )}
                    data-testid={`search-try-match-${m}`}
                  >
                    <Text size="small" weight="plus">
                      {t(`searchSettings.try.${m}`)}
                    </Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {t(`searchSettings.try.${m}Hint`, { query })}
                    </Text>
                  </button>
                )
              })}
            </fieldset>
            <div className="flex flex-wrap items-center gap-1">
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("searchSettings.try.otherWords")}
              </Text>
              <Button size="small" variant="transparent" onClick={() => onAddWord(query)}>
                {t("searchSettings.try.addWord")}
              </Button>
            </div>
            <div className="border-ui-border-base flex flex-col gap-1 border-t pt-3">
              <Text size="small" weight="plus">
                {t("searchSettings.try.changed")}
              </Text>
              {changed.length === 0 ? (
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t("searchSettings.try.changedEmpty")}
                </Text>
              ) : (
                changed.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onQueryChange(o.query)}
                    className="hover:bg-ui-bg-base-hover flex items-center justify-between gap-2 rounded-md px-1 py-1.5 text-left outline-none focus-visible:shadow-borders-focus"
                  >
                    <Text size="small">“{o.query}”</Text>
                    <Text size="xsmall" className="text-ui-fg-subtle shrink-0">
                      {t("searchSettings.try.changedMeta", { pinned: o.pinned_product_ids.length, hidden: o.hidden_product_ids.length })}
                    </Text>
                  </button>
                ))
              )}
            </div>
          </Container>
        </div>
      )}
    </div>
  )
}

type ResultRowProps = {
  product: VendorTryProduct
  position: string
  state: "pinned" | "found" | "hidden"
  busy: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onPin: () => void
  onHide: () => void
  onMove: (delta: -1 | 1) => void
}

const ResultRow = ({ product, position, state, busy, canMoveUp, canMoveDown, onPin, onHide, onMove }: ResultRowProps) => {
  const { t } = useTranslation()
  return (
    <li
      className={clx(
        "grid grid-cols-[24px_40px_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-1.5",
        state === "pinned" && "bg-ui-bg-highlight",
        state === "hidden" && "opacity-60"
      )}
      data-testid={`search-try-row-${product.id}`}
    >
      <Text size="small" className="text-ui-fg-subtle text-right">
        {position}
      </Text>
      <span className="bg-ui-bg-component size-10 overflow-hidden rounded-md">
        {product.thumbnail && <img src={product.thumbnail} alt="" className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0">
        <Text size="small" weight="plus" className="truncate">
          {product.title}
        </Text>
        <Badge size="2xsmall" color={state === "pinned" ? "blue" : state === "hidden" ? "red" : "grey"}>
          {t(`searchSettings.try.${state}Tag`)}
        </Badge>
      </span>
      <span className="flex items-center gap-1">
        {state === "pinned" && (
          <>
            <IconButton size="small" variant="transparent" disabled={busy || !canMoveUp} onClick={() => onMove(-1)} aria-label={t("searchSettings.try.moveUp", { title: product.title })}>
              <ArrowUpMini />
            </IconButton>
            <IconButton size="small" variant="transparent" disabled={busy || !canMoveDown} onClick={() => onMove(1)} aria-label={t("searchSettings.try.moveDown", { title: product.title })}>
              <ArrowDownMini />
            </IconButton>
          </>
        )}
        {state !== "hidden" && (
          <Button size="small" variant="secondary" disabled={busy} onClick={onPin}>
            {state === "pinned" ? t("searchSettings.try.unpin") : t("searchSettings.try.pin")}
          </Button>
        )}
        <Button size="small" variant="secondary" disabled={busy} onClick={onHide}>
          {state === "hidden" ? t("searchSettings.try.show") : t("searchSettings.try.hide")}
        </Button>
      </span>
    </li>
  )
}

/** Find a product in the catalogue and pin it to this search. */
const AddMissing = ({ exclude, onAdd, busy }: { exclude: string[]; onAdd: (id: string) => void; busy: boolean }) => {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(timer)
  }, [text])
  const { data, isFetching } = useQuery<{ products: { id: string; title: string; thumbnail: string | null }[] }>({
    queryKey: ["vendor-search-add-missing", q],
    queryFn: () => fetchQuery("/vendor/products", { method: "GET", query: { q, fields: "id,title,thumbnail", limit: 6 } }),
    enabled: q.length > 0,
  })
  const options = (data?.products ?? []).filter((p) => !exclude.includes(p.id))

  return (
    <div className="flex flex-col gap-1.5 px-4 py-3">
      <Label size="small" weight="plus" htmlFor={id}>
        {t("searchSettings.try.addMissing")}
      </Label>
      <Input id={id} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("searchSettings.try.searchCatalogue")} data-testid="search-try-add-missing" />
      {q && (
        <ul className="m-0 flex list-none flex-col p-0" aria-live="polite">
          {isFetching && options.length === 0 && (
            <li>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("searchSettings.loading")}
              </Text>
            </li>
          )}
          {options.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onAdd(p.id)
                  setText("")
                }}
                className="hover:bg-ui-bg-base-hover flex w-full items-center gap-2 rounded px-1 py-1 text-left outline-none focus-visible:shadow-borders-focus disabled:opacity-60"
                aria-label={t("searchSettings.try.add", { title: p.title })}
              >
                <span className="bg-ui-bg-component size-8 shrink-0 overflow-hidden rounded">
                  {p.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}
                </span>
                <Text size="small" className="min-w-0 flex-1 truncate">
                  {p.title}
                </Text>
                <Plus className="text-ui-fg-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Text size="xsmall" className="text-ui-fg-subtle">
        {t("searchSettings.try.addMissingHint")}
      </Text>
    </div>
  )
}
