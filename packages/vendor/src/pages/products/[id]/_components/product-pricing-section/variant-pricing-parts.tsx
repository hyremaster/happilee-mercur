import type { VendorVariantPricing } from "@mercurjs/types"
import { ExclamationCircle } from "@medusajs/icons"
import { Badge, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { formatMoney } from "@lib/store-pricing"

import { providerName } from "./provider"

const SOURCE_COLOR = { mrp: "grey", offer: "green", pos: "purple", sale: "blue" } as const

/** Words for one variant's prices, shared by the product and variant pages. */
export const useVariantPricingText = (currency: string) => {
  const { t } = useTranslation()
  const money = (n: number | null) => formatMoney(n, currency)
  return {
    money,
    /** The store's own price; a POS price only when it is below the MRP. */
    selling: (v: VendorVariantPricing) => {
      if (v.manual_offer_price !== null) return money(v.manual_offer_price)
      if (v.synced_selling_price !== null && (v.mrp === null || v.synced_selling_price < v.mrp)) {
        return t("storePricing.section.posPrice", { provider: providerName(t, v.pos_provider_id), price: money(v.synced_selling_price) })
      }
      return t("storePricing.section.sameAsMrp")
    },
    source: (v: VendorVariantPricing) => {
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
    },
  }
}

/** What customers pay, its discount, why, and any group-only prices. */
export const PaysCell = ({ v, currency }: { v: VendorVariantPricing; currency: string }) => {
  const { t } = useTranslation()
  const text = useVariantPricingText(currency)
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Text size="small" weight="plus">
          {text.money(v.effective_price)}
        </Text>
        {v.discount_pct > 0 && (
          <Text size="xsmall" className="text-ui-tag-green-text">
            {t("storePricing.section.off", { pct: v.discount_pct })}
          </Text>
        )}
      </div>
      {v.effective_source && (
        <Badge size="2xsmall" color={SOURCE_COLOR[v.effective_source]}>
          {text.source(v)}
        </Badge>
      )}
      {v.group_sales.map((g) => (
        <Text key={g.price_list_id} size="xsmall" className="text-ui-fg-subtle">
          {t("storePricing.section.groupPrice", { price: text.money(g.amount), groups: g.customer_group_names.join(", ") })}
        </Text>
      ))}
    </div>
  )
}

/** Things the vendor should know about a variant's price. */
export const PricingNotices = ({ v, currency }: { v: VendorVariantPricing; currency: string }) => {
  const { t } = useTranslation()
  const money = (n: number | null) => formatMoney(n, currency)
  const provider = providerName(t, v.pos_provider_id)
  return (
    <>
      {v.offer_overridden_by_pos && (
        <Text size="xsmall" className="text-ui-tag-orange-text flex items-start gap-1" data-testid={`pricing-undercut-${v.variant_id}`}>
          <ExclamationCircle className="mt-px shrink-0" />
          {t("storePricing.notices.undercut", { offer: money(v.manual_offer_price), pos: money(v.synced_selling_price), provider })}
        </Text>
      )}
      {v.pos_price_hold_reason && (
        <Text size="xsmall" className="text-ui-tag-orange-text">
          {t("storePricing.notices.held", { provider, reason: v.pos_price_hold_reason.replace(/_/g, " ") })}
        </Text>
      )}
    </>
  )
}
