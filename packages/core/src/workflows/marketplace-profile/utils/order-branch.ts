import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { DeliverySlotModuleService } from "../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { loadOrderShippingMethods } from "./order-fulfillment-type"

export type OrderLine = {
  id: string
  title: string
  variant_id: string | null
  quantity: number
  fulfilled: number
  requires_shipping: boolean
  inventory_item_ids: string[]
}

type OrderRow = {
  id: string
  status?: string
  shipping_address?: { postal_code?: string | null; metadata?: Record<string, unknown> | null } | null
  fulfillments?: Array<{ location_id?: string | null; canceled_at?: string | Date | null }>
  items?: Array<{
    id: string
    title?: string | null
    quantity: unknown
    variant_id?: string | null
    requires_shipping?: boolean | null
    detail?: { quantity?: unknown; fulfilled_quantity?: unknown } | null
  }>
}

/** Quantities may come back as numbers, numeric strings or BigNumber-like objects. */
const toNum = (v: unknown): number => {
  if (v && typeof v === "object") {
    const o = v as { numeric?: unknown; value?: unknown }
    return toNum(o.numeric ?? o.value)
  }
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** The order with what branch logic needs: address, items left to fulfil, fulfilments. */
export async function loadOrderForBranch(container: MedusaContainer, orderId: string) {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: [
      "id",
      "status",
      "shipping_address.postal_code",
      "shipping_address.metadata",
      "fulfillments.location_id",
      "fulfillments.canceled_at",
      "items.id",
      "items.title",
      "items.quantity",
      "items.variant_id",
      "items.requires_shipping",
      "items.detail.quantity",
      "items.detail.fulfilled_quantity",
    ],
    filters: { id: orderId },
  })
  const order = data[0] as OrderRow | undefined
  if (!order) return null
  const variantIds = [...new Set((order.items ?? []).map((i) => i.variant_id).filter((id): id is string => !!id))]
  const { data: variants } = variantIds.length
    ? await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "product_variant",
        fields: ["id", "inventory_items.inventory_item_id"],
        filters: { id: variantIds },
      })
    : { data: [] as unknown[] }
  const inventoryOf = new Map(
    (variants as Array<{ id: string; inventory_items?: Array<{ inventory_item_id: string }> | null }>).map((v) => [
      v.id,
      (v.inventory_items ?? []).map((x) => x.inventory_item_id),
    ])
  )
  const lines: OrderLine[] = (order.items ?? []).map((i) => ({
    id: i.id,
    title: i.title ?? "",
    variant_id: i.variant_id ?? null,
    quantity: toNum(i.detail?.quantity ?? i.quantity),
    fulfilled: toNum(i.detail?.fulfilled_quantity),
    requires_shipping: i.requires_shipping !== false,
    inventory_item_ids: i.variant_id ? inventoryOf.get(i.variant_id) ?? [] : [],
  }))
  const activeFulfillments = (order.fulfillments ?? []).filter((f) => !f.canceled_at)
  return { order, lines, activeFulfillments }
}

/**
 * The branch an order is packed at: the one it was moved to or routed to at
 * checkout, else where its delivery slot is booked, else its shipping option's location.
 */
export async function resolveOrderBranchId(
  container: MedusaContainer,
  orderId: string,
  order?: OrderRow | null
): Promise<string | null> {
  const profile = container.resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
  const [extension] = await profile.listOrderExtensions({ order_id: orderId })
  if (extension?.fulfilment_location_id) return extension.fulfilment_location_id
  try {
    const slots = container.resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)
    const [booking] = await slots.listSlotBookings({ order_id: orderId })
    if (booking?.stock_location_id) return booking.stock_location_id
  } catch {
    // Delivery slots are optional.
  }
  for (const m of await loadOrderShippingMethods(container, orderId)) {
    if (m.location_id) return m.location_id
  }
  return null
}

/** Quantities still to fulfil, per line item. */
export const remainingLines = (lines: OrderLine[]) =>
  lines
    .map((l) => ({ ...l, remaining: Math.max(l.quantity - l.fulfilled, 0) }))
    .filter((l) => l.remaining > 0)
