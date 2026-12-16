// Route: /products/:id/prices OR /products/:id/variants/:variant_id/prices
import { Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

import { Skeleton } from "@components/common/skeleton"
import { RouteDrawer } from "@components/modals"
import { useProductPricing } from "@hooks/api/store-pricing"

import { PricingEdit } from "./pricing-edit"

export const Component = () => {
  const { id, product_id, variant_id } = useParams()
  const productId = (id || product_id) as string
  const { t } = useTranslation()
  const { data, isPending, isError, error } = useProductPricing(productId)

  if (isError) {
    throw error
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("storePricing.edit.title")}</Heading>
        </RouteDrawer.Title>
        <RouteDrawer.Description asChild>
          <Text size="small" className="text-ui-fg-subtle">
            {t("storePricing.edit.description")}
          </Text>
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      {!isPending && data ? (
        <PricingEdit productId={productId} pricing={data} focusVariantId={variant_id} />
      ) : (
        <RouteDrawer.Body>
          <div className="flex flex-col gap-y-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        </RouteDrawer.Body>
      )}
    </RouteDrawer>
  )
}
