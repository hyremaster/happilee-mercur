import type { VendorVariantPricing } from "@mercurjs/types"
import { ExclamationCircle } from "@medusajs/icons"
import { Badge, Button, Container, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { useProductPricing } from "@hooks/api/store-pricing"
import { formatMoney } from "@lib/store-pricing"

import { useProductDetailContext } from "../../context"
import { providerName } from "./provider"

const SOURCE_COLOR = { mrp: "grey", offer: "green", pos: "purple", sale: "blue" } as const

/**
 * Each variant's MRP, the store's selling price and what customers pay,
 * with the reason. Prices are edited in the drawer at `prices`.
 */
export const ProductPricingSection = () => {
  const { t } = useTranslation()
  const { product } = useProductDetailContext()
  const { data, isPending, isError, refetch } = useProductPricing(product.id)
  const currency = data?.currency_code ?? "inr"
  const money = (n: number | null) => formatMoney(n, currency)

  const sourceLabel = (v: VendorVariantPricing) => {
    switch (v.effective_source) {
      case "offer":
        return t("storePricing.sources.offer")
      case "pos":
        return t("storePricing.sources.pos", { provider: providerName(t, v.pos_provider_id) })
      case "sale":
        return t("storePricing.sources.sale", { title: v.public_sale?.title ?? "" })
      default:
        return t("storePricing.sources.mrp")
    }
  }

  return (
    <Container className="divide-y p-0" data-testid="product-pricing-section">
      <div className="flex items-start justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2">{t("storePricing.section.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("storePricing.section.description")}
          </Text>
        </div>
        <Button size="small" variant="secondary" asChild>
          <Link to="prices" data-testid="product-pricing-edit">
            {t("storePricing.section.edit")}
          </Link>
        </Button>
      </div>

      {isError ? (
        <div className="flex items-center gap-2 px-6 py-4">
          <Text size="small" className="text-ui-fg-error">
            {t("storePricing.section.loadFailed")}
          </Text>
          <Button size="small" variant="transparent" onClick={() => void refetch()}>
            {t("storePricing.section.retry")}
          </Button>
        </div>
      ) : isPending ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {t("storePricing.section.loading")}
        </Text>
      ) : !data || data.variants.length === 0 ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {t("storePricing.section.empty")}
        </Text>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="txt-compact-xsmall-plus text-ui-fg-subtle">
                <th className="px-6 py-2 font-medium">{t("storePricing.section.variant")}</th>
                <th className="px-2 py-2 text-right font-medium">{t("storePricing.section.mrp")}</th>
                <th className="px-2 py-2 text-right font-medium">{t("storePricing.section.selling")}</th>
                <th className="px-2 py-2 text-right font-medium">{t("storePricing.section.pays")}</th>
                <th className="px-6 py-2 font-medium">{t("storePricing.section.why")}</th>
              </tr>
            </thead>
            <tbody>
              {data.variants.map((v) => {
                const provider = providerName(t, v.pos_provider_id)
                const selling =
                  v.manual_offer_price !== null
                    ? money(v.manual_offer_price)
                    : v.synced_selling_price !== null
                      ? t("storePricing.section.posPrice", { provider, price: money(v.synced_selling_price) })
                      : t("storePricing.section.sameAsMrp")
                return (
                  <tr key={v.variant_id} className="border-ui-border-base border-t align-top" data-testid={`pricing-row-${v.variant_id}`}>
                    <td className="px-6 py-3">
                      <Text size="small" weight="plus">
                        {v.title}
                      </Text>
                      {v.sku && (
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {v.sku}
                        </Text>
                      )}
                      {v.offer_overridden_by_pos && (
                        <Text size="xsmall" className="text-ui-tag-orange-text mt-1 flex items-start gap-1" data-testid={`pricing-undercut-${v.variant_id}`}>
                          <ExclamationCircle className="mt-px shrink-0" />
                          {t("storePricing.notices.undercut", { offer: money(v.manual_offer_price), pos: money(v.synced_selling_price), provider })}
                        </Text>
                      )}
                      {v.pos_price_hold_reason && (
                        <Text size="xsmall" className="text-ui-tag-orange-text mt-1">
                          {t("storePricing.notices.held", { provider, reason: v.pos_price_hold_reason.replace(/_/g, " ") })}
                        </Text>
                      )}
                    </td>
                    <td className="px-2 py-3 text-right">
                      <Text size="small">{money(v.mrp)}</Text>
                      {v.is_pos_synced && (
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {t("storePricing.section.fromPos", { provider })}
                        </Text>
                      )}
                    </td>
                    <td className="px-2 py-3 text-right">
                      <Text size="small">{selling}</Text>
                    </td>
                    <td className="px-2 py-3 text-right">
                      <Text size="small" weight="plus">
                        {money(v.effective_price)}
                      </Text>
                      {v.discount_pct > 0 && (
                        <Text size="xsmall" className="text-ui-tag-green-text">
                          {t("storePricing.section.off", { pct: v.discount_pct })}
                        </Text>
                      )}
                      {v.group_sales.map((g) => (
                        <Text key={g.price_list_id} size="xsmall" className="text-ui-fg-subtle">
                          {t("storePricing.section.groupPrice", { price: money(g.amount), groups: g.customer_group_names.join(", ") })}
                        </Text>
                      ))}
                    </td>
                    <td className="px-6 py-3">
                      {v.effective_source && (
                        <Badge size="2xsmall" color={SOURCE_COLOR[v.effective_source]}>
                          {sourceLabel(v)}
                        </Badge>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="px-6 py-3">
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("storePricing.section.footer")}{" "}
          <Link to="/price-lists" className="text-ui-fg-interactive">
            {t("storePricing.section.salesLink")}
          </Link>
        </Text>
      </div>
    </Container>
  )
}
