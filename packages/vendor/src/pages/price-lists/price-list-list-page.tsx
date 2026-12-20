import type { SaleState, VendorSaleDTO } from "@mercurjs/types"
import { InformationCircleSolid } from "@medusajs/icons"
import { Badge, Button, Container, Heading, Tabs, Text } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, Outlet } from "react-router-dom"

import { SingleColumnPage } from "@components/layout/pages"
import { useSales } from "@hooks/api/store-pricing"
import { formatMoney } from "@lib/store-pricing"

import { discountValueText, relativeTime, shortDate } from "./_lib/sale-format"
import { Can } from "@components/common/can"

const STATES: SaleState[] = ["running", "upcoming", "draft", "ended"]
const STATE_COLOR: Record<SaleState, "green" | "blue" | "grey"> = { running: "green", upcoming: "blue", draft: "grey", ended: "grey" }

/** Copy for one sale row: what it gives, who gets it and when. */
export const useSaleText = (currency: string) => {
  const { t, i18n } = useTranslation()
  const now = new Date()
  const money = (n: number) => formatMoney(n, currency)
  return {
    offer: (s: VendorSaleDTO) =>
      s.rule
        ? `${t(`sales.discount.${s.rule.discount_type}`, { value: discountValueText(s.rule, money) })} · ${t("sales.list.variants", { count: s.priced_variant_count })}`
        : `${t("sales.list.legacy")} · ${t("sales.list.variants", { count: s.priced_variant_count })}`,
    who: (s: VendorSaleDTO) =>
      s.customer_group_ids.length ? t("sales.list.group", { names: s.customer_group_names.join(", ") }) : t("sales.list.everyone"),
    when: (s: VendorSaleDTO) => {
      if (s.starts_at && s.ends_at) return t("sales.list.between", { from: shortDate(s.starts_at, now), to: shortDate(s.ends_at, now) })
      if (s.starts_at) return t("sales.list.from", { date: shortDate(s.starts_at, now) })
      if (s.ends_at) return t("sales.list.until", { date: shortDate(s.ends_at, now) })
      return s.state === "draft" ? t("sales.list.noDates") : t("sales.list.always")
    },
    whenSub: (s: VendorSaleDTO) => {
      if (s.state === "running" && s.ends_at) return t("sales.list.endsIn", { when: relativeTime(s.ends_at, now, i18n.language) })
      if (s.state === "upcoming" && s.starts_at) return t("sales.list.startsIn", { when: relativeTime(s.starts_at, now, i18n.language) })
      if (s.state === "ended" && s.ends_at) return t("sales.list.endedAgo", { when: relativeTime(s.ends_at, now, i18n.language) })
      return ""
    },
  }
}

const Root = ({ children }: { children?: ReactNode }) => {
  const { t } = useTranslation()
  const [tab, setTab] = useState<SaleState>("running")
  const { data, isPending, isError, refetch } = useSales()
  const text = useSaleText(data?.currency_code ?? "inr")
  const sales = data?.sales ?? []
  const shown = sales.filter((s) => s.state === tab)

  return (
    <SingleColumnPage>
      {children ?? (
        <Container className="divide-y p-0" data-testid="sales-list">
          <div className="flex flex-col gap-3 px-6 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Heading level="h1">{t("priceLists.domain")}</Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("priceLists.subtitle")}
                </Text>
              </div>
              <Can permission="sale:create">
                <Button size="small" asChild>
                  <Link to="create" data-testid="sales-new">
                    {t("sales.list.new")}
                  </Link>
                </Button>
              </Can>
            </div>
            <div className="bg-ui-bg-subtle flex items-start gap-2 rounded-lg px-3 py-2">
              <InformationCircleSolid className="text-ui-fg-subtle mt-0.5 shrink-0" />
              <Text size="small" className="text-ui-fg-subtle">
                {t("sales.list.note")}
              </Text>
            </div>
            <Tabs value={tab} onValueChange={(v) => setTab(v as SaleState)}>
              <Tabs.List className="flex-wrap pb-3">
                {STATES.map((s) => (
                  <Tabs.Trigger key={s} value={s} data-testid={`sales-tab-${s}`}>
                    {t(`sales.list.tabs.${s}`)}
                    <span className="text-ui-fg-muted ml-1">{sales.filter((x) => x.state === s).length}</span>
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
            </Tabs>
          </div>
          {isError ? (
            <div className="flex items-center gap-2 px-6 py-4">
              <Text size="small" className="text-ui-fg-error">
                {t("sales.list.loadFailed")}
              </Text>
              <Button size="small" variant="transparent" onClick={() => void refetch()}>
                {t("sales.list.retry")}
              </Button>
            </div>
          ) : isPending ? (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              {t("storePricing.section.loading")}
            </Text>
          ) : shown.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              {t("sales.list.empty")}
            </Text>
          ) : (
            shown.map((s) => (
              <Link
                key={s.id}
                to={s.id}
                className="hover:bg-ui-bg-base-hover grid grid-cols-1 items-center gap-2 px-6 py-3 outline-none focus-visible:shadow-borders-focus md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto]"
                data-testid={`sale-row-${s.id}`}
              >
                <div className="min-w-0">
                  <Text size="small" weight="plus" className="truncate">
                    {s.title}
                  </Text>
                  <Text size="small" className="text-ui-fg-subtle">
                    {text.offer(s)}
                  </Text>
                  {s.mrp_changed_variant_count > 0 && (
                    <Text size="xsmall" className="text-ui-tag-orange-text">
                      {t("sales.list.mrpChanged", { count: s.mrp_changed_variant_count })}
                    </Text>
                  )}
                </div>
                <Text size="small" className="text-ui-fg-subtle">
                  {text.who(s)}
                </Text>
                <div>
                  <Text size="small" className="text-ui-fg-subtle">
                    {text.when(s)}
                  </Text>
                  {text.whenSub(s) && (
                    <Text size="xsmall" className={s.state === "running" ? "text-ui-tag-orange-text" : "text-ui-fg-muted"}>
                      {text.whenSub(s)}
                    </Text>
                  )}
                </div>
                <Badge size="2xsmall" color={STATE_COLOR[s.state]}>
                  {t(`sales.states.${s.state}`)}
                </Badge>
              </Link>
            ))
          )}
        </Container>
      )}
      <Outlet />
    </SingleColumnPage>
  )
}

export const PriceListListPage = Object.assign(Root, {})
