import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { useProductPricing } from "@hooks/api/store-pricing"

import { useProductDetailContext } from "../../context"
import { providerName } from "./provider"
import { PaysCell, PricingNotices, useVariantPricingText } from "./variant-pricing-parts"

const GRID = "grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.2fr)]"

/**
 * One row per variant: MRP, the store's selling price and what customers pay,
 * with the reason. A product has no price of its own; each variant does.
 * Prices are edited in the drawer at `prices`.
 */
export const ProductPricingSection = () => {
  const { t } = useTranslation()
  const { product } = useProductDetailContext()
  const { data, isPending, isError, refetch } = useProductPricing(product.id)
  const currency = data?.currency_code ?? "inr"
  const text = useVariantPricingText(currency)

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
        <div>
          <div className={`${GRID} txt-compact-xsmall-plus text-ui-fg-subtle hidden px-6 py-2 md:grid`} aria-hidden="true">
            <span>{t("storePricing.section.variant")}</span>
            <span>{t("storePricing.section.mrp")}</span>
            <span>{t("storePricing.section.selling")}</span>
            <span>{t("storePricing.section.pays")}</span>
          </div>
          <ul className="m-0 list-none p-0">
            {data.variants.map((v) => (
              <li key={v.variant_id} className={`${GRID} border-ui-border-base border-t px-6 py-3`} data-testid={`pricing-row-${v.variant_id}`}>
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <Text size="small" weight="plus" className="break-words">
                    {v.title}
                  </Text>
                  {v.sku && (
                    <Text size="xsmall" className="text-ui-fg-subtle break-all">
                      {v.sku}
                    </Text>
                  )}
                  <PricingNotices v={v} currency={currency} />
                </div>
                <div>
                  <Text size="xsmall" className="text-ui-fg-subtle md:hidden">
                    {t("storePricing.section.mrp")}
                  </Text>
                  <Text size="small">{text.money(v.mrp)}</Text>
                  {v.is_pos_synced && (
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {t("storePricing.section.fromPos", { provider: providerName(t, v.pos_provider_id) })}
                    </Text>
                  )}
                </div>
                <div>
                  <Text size="xsmall" className="text-ui-fg-subtle md:hidden">
                    {t("storePricing.section.selling")}
                  </Text>
                  <Text size="small">{text.selling(v)}</Text>
                </div>
                <div className="col-span-2 md:col-span-1">
                  <Text size="xsmall" className="text-ui-fg-subtle md:hidden">
                    {t("storePricing.section.pays")}
                  </Text>
                  <PaysCell v={v} currency={currency} />
                </div>
              </li>
            ))}
          </ul>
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
