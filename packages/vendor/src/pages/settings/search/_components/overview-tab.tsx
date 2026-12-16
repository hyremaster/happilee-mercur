import { Badge, Button, Container, Heading, Text, clx } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { percentChange, readIgnored, sharePercent, writeIgnored } from "../_lib/search-logic"
import { useVendorSearchAnalytics } from "../_lib/use-vendor-search"

const PERIODS = [7, 30, 90] as const

const browserStore = () => (typeof window === "undefined" ? undefined : window.localStorage)

type OverviewTabProps = {
  onAddWord: (term: string) => void
  onTry: (term: string) => void
}

/** What shoppers search for, what found nothing, and one-click fixes. */
export const OverviewTab = ({ onAddWord, onTry }: OverviewTabProps) => {
  const { t } = useTranslation()
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30)
  const [ignored, setIgnored] = useState<string[]>(() => readIgnored(browserStore()))
  const [showIgnored, setShowIgnored] = useState(false)
  const { data, isPending, isError, refetch } = useVendorSearchAnalytics(25, days)

  const ignore = (term: string) => {
    const next = [...ignored, term]
    setIgnored(next)
    writeIgnored(browserStore(), next)
  }

  const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "")
  const changeText = (now: number, before: number) => {
    const pct = percentChange(now, before)
    return pct === null ? t("searchSettings.overview.noChange") : t("searchSettings.overview.change", { sign: signed(pct), value: Math.abs(pct), days })
  }

  if (isError) {
    return (
      <Container className="flex items-center gap-2 px-6 py-4">
        <Text size="small" className="text-ui-fg-error">
          {t("searchSettings.loadFailed")}
        </Text>
        <Button size="small" variant="transparent" onClick={() => void refetch()}>
          {t("searchSettings.retry")}
        </Button>
      </Container>
    )
  }

  const cur = data?.summary.current
  const prev = data?.summary.previous
  const nohitShare = cur ? sharePercent(cur.nohits, cur.searches) : 0
  const prevNohitShare = prev ? sharePercent(prev.nohits, prev.searches) : 0
  const pointDiff = Math.round((nohitShare - prevNohitShare) * 10) / 10
  const nohits = (data?.nohits_queries ?? []).filter((n) => showIgnored || !ignored.includes(n.query))
  const ignoredCount = (data?.nohits_queries ?? []).filter((n) => ignored.includes(n.query)).length

  const tiles = cur && prev
    ? [
        { label: t("searchSettings.overview.searches"), value: cur.searches.toLocaleString(), note: changeText(cur.searches, prev.searches), good: cur.searches >= prev.searches },
        {
          label: t("searchSettings.overview.nohits"),
          value: `${nohitShare}%`,
          note: prev.searches > 0 ? t("searchSettings.overview.changePoints", { sign: signed(pointDiff), value: Math.abs(pointDiff), days }) : t("searchSettings.overview.noChange"),
          good: pointDiff <= 0,
        },
        {
          label: t("searchSettings.overview.pickers"),
          value: cur.pickers === null ? "—" : cur.pickers.toLocaleString(),
          note: cur.pickers !== null && prev.pickers !== null ? changeText(cur.pickers, prev.pickers) : t("searchSettings.overview.pickersNote"),
          good: cur.pickers !== null && prev.pickers !== null && cur.pickers >= prev.pickers,
        },
      ]
    : []

  return (
    <div className="flex flex-col gap-4" data-testid="search-overview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Text size="small" className="text-ui-fg-subtle">
          {t("searchSettings.overview.period", { days })}
        </Text>
        <fieldset className="bg-ui-bg-disabled m-0 grid min-w-0 grid-cols-3 gap-px rounded-md border-0 p-px">
          <legend className="sr-only">{t("searchSettings.overview.periodLabel")}</legend>
          {PERIODS.map((p) => (
            <Button
              key={p}
              type="button"
              size="small"
              variant={days === p ? "secondary" : "transparent"}
              aria-pressed={days === p}
              onClick={() => setDays(p)}
              className={clx(days !== p && "text-ui-fg-muted hover:text-ui-fg-base")}
              data-testid={`search-period-${p}`}
            >
              {t("searchSettings.overview.days", { count: p })}
            </Button>
          ))}
        </fieldset>
      </div>

      {isPending ? (
        <Text size="small" className="text-ui-fg-subtle">
          {t("searchSettings.loading")}
        </Text>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {tiles.map((tile) => (
              <Container key={tile.label} className="flex flex-col gap-0.5 px-4 py-3">
                <Text size="small" className="text-ui-fg-subtle">
                  {tile.label}
                </Text>
                <Text className="text-2xl font-semibold">{tile.value}</Text>
                <Text size="xsmall" className={tile.good ? "text-ui-tag-green-text" : "text-ui-fg-subtle"}>
                  {tile.note}
                </Text>
              </Container>
            ))}
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Container className="divide-y p-0" data-testid="search-attention">
              <div className="px-4 py-3">
                <Heading level="h2">{t("searchSettings.overview.attention")}</Heading>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t("searchSettings.overview.attentionHint")}
                </Text>
              </div>
              {nohits.length === 0 ? (
                <Text size="small" className="text-ui-fg-subtle px-4 py-3">
                  {t("searchSettings.overview.attentionEmpty")}
                </Text>
              ) : (
                nohits.map((n) => (
                  <div key={n.query} className="flex flex-col gap-2 px-4 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <Text size="small" weight="plus">
                        “{n.query}”
                      </Text>
                      <Text size="xsmall" className="text-ui-fg-subtle shrink-0">
                        {t("searchSettings.overview.times", { count: n.count })}
                      </Text>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="small" variant="secondary" onClick={() => onAddWord(n.query)}>
                        {t("searchSettings.overview.addWord")}
                      </Button>
                      <Button size="small" variant="secondary" onClick={() => onTry(n.query)}>
                        {t("searchSettings.overview.chooseProducts")}
                      </Button>
                      {!ignored.includes(n.query) && (
                        <Button size="small" variant="transparent" onClick={() => ignore(n.query)}>
                          {t("searchSettings.overview.ignore")}
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
              {ignoredCount > 0 && (
                <div className="flex items-center justify-between gap-2 px-4 py-2">
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {t("searchSettings.overview.ignoredHint", { count: ignoredCount })}
                  </Text>
                  <Button size="small" variant="transparent" aria-pressed={showIgnored} onClick={() => setShowIgnored((v) => !v)}>
                    {t("searchSettings.overview.showIgnored")}
                  </Button>
                </div>
              )}
            </Container>

            <Container className="divide-y p-0" data-testid="search-top">
              <div className="px-4 py-3">
                <Heading level="h2">{t("searchSettings.overview.top")}</Heading>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t("searchSettings.overview.topHint")}
                </Text>
              </div>
              {(data?.popular_queries ?? []).length === 0 ? (
                <Text size="small" className="text-ui-fg-subtle px-4 py-3">
                  {t("searchSettings.overview.topEmpty")}
                </Text>
              ) : (
                (data?.popular_queries ?? []).map((p) => {
                  const pct = percentChange(p.count, p.previous_count ?? 0)
                  return (
                    <div key={p.query} className="grid grid-cols-[minmax(0,1fr)_56px_64px_auto] items-center gap-2 px-4 py-2">
                      <Text size="small" weight="plus" className="truncate">
                        {p.query}
                      </Text>
                      <Text size="small" className="text-ui-fg-subtle text-right">
                        {p.count.toLocaleString()}
                      </Text>
                      <span className="text-right">
                        {pct === null ? (
                          <Badge size="2xsmall" color="blue">
                            {t("searchSettings.overview.new")}
                          </Badge>
                        ) : (
                          <Text size="xsmall" className={pct >= 0 ? "text-ui-tag-green-text" : "text-ui-tag-red-text"}>
                            {signed(pct)}
                            {Math.abs(pct)}%
                          </Text>
                        )}
                      </span>
                      <Button size="small" variant="secondary" onClick={() => onTry(p.query)}>
                        {t("searchSettings.overview.tryIt")}
                      </Button>
                    </div>
                  )
                })
              )}
            </Container>
          </div>
        </>
      )}
    </div>
  )
}
