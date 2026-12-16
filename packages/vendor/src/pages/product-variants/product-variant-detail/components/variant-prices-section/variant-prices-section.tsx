import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { ExtendedAdminProductVariant } from "@custom-types/products"
import { useProductPricing } from "@hooks/api/store-pricing"

import { providerName } from "../../../../products/[id]/_components/product-pricing-section/provider"
import {
  PaysCell,
  PricingNotices,
  useVariantPricingText,
} from "../../../../products/[id]/_components/product-pricing-section/variant-pricing-parts"

type VariantPricesSectionProps = {
  variant: ExtendedAdminProductVariant
}

/**
 * This variant's MRP, the store's selling price and what customers pay, the
 * same as its row in the product's Pricing section.
 */
export function VariantPricesSection({ variant }: VariantPricesSectionProps) {
  const { t } = useTranslation()
  const { data, isPending, isError, refetch } = useProductPricing(variant.product_id as string)
  const currency = data?.currency_code ?? "inr"
  const text = useVariantPricingText(currency)
  const v = data?.variants.find((x) => x.variant_id === variant.id)

  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-2 items-start gap-3 px-6 py-3">
      <Text size="small" weight="plus" className="text-ui-fg-subtle">
        {label}
      </Text>
      <div className="min-w-0">{value}</div>
    </div>
  )

  return (
    <Container className="flex flex-col divide-y p-0" data-testid="variant-pricing-card">
      <div className="flex items-center justify-between gap-3 px-6 py-4">
        <Heading level="h2">{t("storePricing.section.title")}</Heading>
        <Button size="small" variant="secondary" asChild>
          <Link to={`/products/${variant.product_id}/variants/${variant.id}/prices`}>{t("storePricing.section.edit")}</Link>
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
      ) : isPending || !v ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {t("storePricing.section.loading")}
        </Text>
      ) : (
        <>
          {row(
            t("storePricing.section.mrp"),
            <>
              <Text size="small">{text.money(v.mrp)}</Text>
              {v.is_pos_synced && (
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t("storePricing.section.fromPos", { provider: providerName(t, v.pos_provider_id) })}
                </Text>
              )}
            </>
          )}
          {row(t("storePricing.section.selling"), <Text size="small">{text.selling(v)}</Text>)}
          {row(t("storePricing.section.pays"), <PaysCell v={v} currency={currency} />)}
          {(v.offer_overridden_by_pos || v.pos_price_hold_reason) && (
            <div className="px-6 py-3">
              <PricingNotices v={v} currency={currency} />
            </div>
          )}
        </>
      )}
    </Container>
  )
}
