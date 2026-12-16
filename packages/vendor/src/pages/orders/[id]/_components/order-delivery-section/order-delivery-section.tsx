import { HttpTypes } from "@medusajs/types"
import { Container, Heading } from "@medusajs/ui"
import { StoreFeatureKey } from "@mercurjs/types"
import { useTranslation } from "react-i18next"

import { SectionRow } from "@components/common/section"
import { useStoreFeatures } from "@hooks/api/store-features"

import {
  formatDeliverySlotBadge,
  OrderDeliverySlot,
} from "../../../../../lib/delivery-slot"

/** Store fields the vendor order API adds to an order (see enrich-vendor-orders). */
type OrderWithDelivery = HttpTypes.AdminOrder & {
  stock_location?: { id: string; name: string } | null
  fulfillment_type?: "pickup" | "delivery" | null
  delivery_slot?: OrderDeliverySlot | null
}

type OrderDeliverySectionProps = {
  order: HttpTypes.AdminOrder
}

/** The branch that fulfils the order, delivery or pickup, and the booked slot. */
export const OrderDeliverySection = ({ order }: OrderDeliverySectionProps) => {
  const { t } = useTranslation()
  const { isEnabled } = useStoreFeatures()
  const { stock_location, fulfillment_type, delivery_slot } =
    order as OrderWithDelivery

  if (!stock_location && !fulfillment_type && !delivery_slot) {
    return null
  }

  const slot =
    isEnabled(StoreFeatureKey.DELIVERY_SLOTS) && delivery_slot
      ? formatDeliverySlotBadge(delivery_slot)
      : null

  return (
    <Container className="divide-y p-0" data-testid="order-delivery-section">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{t("orders.delivery.title")}</Heading>
      </div>
      <SectionRow
        title={t("orders.delivery.branch")}
        value={stock_location?.name ?? null}
      />
      <SectionRow
        title={t("orders.delivery.method")}
        value={
          fulfillment_type === "pickup"
            ? t("orders.delivery.pickup")
            : fulfillment_type === "delivery"
              ? t("orders.delivery.delivery")
              : null
        }
      />
      {slot && (
        <SectionRow title={t("orders.delivery.slot")} value={slot.full} />
      )}
    </Container>
  )
}
