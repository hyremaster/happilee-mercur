// Route: /settings/search
import { ArrowPath, EllipsisHorizontal } from "@medusajs/icons"
import { Badge, Container, DropdownMenu, Heading, IconButton, Tabs, Text, toast } from "@medusajs/ui"
import { useCallback, useState } from "react"
import { useTranslation } from "react-i18next"

import { SingleColumnPage } from "@components/layout/pages"

import { OverviewTab } from "./_components/overview-tab"
import { SynonymsTab } from "./_components/synonyms-tab"
import { TrendingSection } from "./_components/trending-section"
import { TryTab } from "./_components/try-tab"
import { readIgnored } from "./_lib/search-logic"
import { useReindexVendorSearch, useVendorSearchAnalytics } from "./_lib/use-vendor-search"

type Tab = "overview" | "try" | "synonyms" | "trending"

/**
 * Settings › Search: what shoppers search for (Overview), each search's
 * results (Try & fix), other words shoppers use (Synonyms), and the terms
 * shown when the search box opens (Trending).
 */
const SearchSettingsPage = () => {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>("overview")
  const [tryQuery, setTryQuery] = useState("")
  const [prefillWords, setPrefillWords] = useState<string[] | null>(null)
  const { data: analytics } = useVendorSearchAnalytics(25, 30)
  const reindex = useReindexVendorSearch()

  const ignored = typeof window === "undefined" ? [] : readIgnored(window.localStorage)
  const attention = (analytics?.nohits_queries ?? []).filter((n) => !ignored.includes(n.query)).length

  const tryTerm = (term: string) => {
    setTryQuery(term)
    setTab("try")
  }
  const addWord = (term: string) => {
    setPrefillWords([term])
    setTab("synonyms")
  }
  const clearPrefill = useCallback(() => setPrefillWords(null), [])

  const rebuild = () =>
    reindex.mutate(undefined, {
      onSuccess: () => toast.success(t("searchSettings.rebuild.queued")),
      onError: () => toast.error(t("searchSettings.rebuild.failed")),
    })

  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <Container className="flex flex-col gap-3 px-6 pb-0 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Heading level="h1">{t("searchSettings.domain")}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                {t("searchSettings.description")}
              </Text>
            </div>
            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <IconButton size="small" variant="transparent" aria-label={t("searchSettings.rebuild.menu")} data-testid="search-more">
                  <EllipsisHorizontal />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onClick={rebuild} disabled={reindex.isPending} className="gap-x-2">
                  <ArrowPath className="text-ui-fg-subtle" />
                  {t("searchSettings.rebuild.now")}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </div>
          <Tabs.List className="flex-wrap pb-3">
            <Tabs.Trigger value="overview" data-testid="search-tab-overview">
              {t("searchSettings.tabs.overview")}
              {attention > 0 && (
                <Badge size="2xsmall" color="orange" className="ml-1.5">
                  {attention}
                </Badge>
              )}
            </Tabs.Trigger>
            <Tabs.Trigger value="try" data-testid="search-tab-try">
              {t("searchSettings.tabs.try")}
            </Tabs.Trigger>
            <Tabs.Trigger value="synonyms" data-testid="search-tab-synonyms">
              {t("searchSettings.tabs.synonyms")}
            </Tabs.Trigger>
            <Tabs.Trigger value="trending" data-testid="search-tab-trending">
              {t("searchSettings.tabs.trending")}
            </Tabs.Trigger>
          </Tabs.List>
        </Container>

        <Tabs.Content value="overview" className="mt-4">
          <OverviewTab onAddWord={addWord} onTry={tryTerm} />
        </Tabs.Content>
        <Tabs.Content value="try" className="mt-4">
          <TryTab query={tryQuery} onQueryChange={setTryQuery} onAddWord={addWord} />
        </Tabs.Content>
        <Tabs.Content value="synonyms" className="mt-4">
          <SynonymsTab prefill={prefillWords} onPrefillUsed={clearPrefill} />
        </Tabs.Content>
        <Tabs.Content value="trending" className="mt-4">
          <TrendingSection suggestions={(analytics?.popular_queries ?? []).map((p) => p.query)} />
        </Tabs.Content>
      </Tabs>
    </SingleColumnPage>
  )
}

export const Component = SearchSettingsPage
