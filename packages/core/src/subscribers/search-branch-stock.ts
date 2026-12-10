import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { InventoryEvents, PricingEvents } from "@medusajs/framework/utils"
import { SearchEvents } from "@mercurjs/types"

import { enqueueSearchSync } from "../workflows/search"

type StockOrPriceEventPayload = {
  id?: string
  ids?: string[]
  variant_ids?: string[]
}

const LEVEL_EVENTS = new Set<string>([
  InventoryEvents.INVENTORY_LEVEL_CREATED,
  InventoryEvents.INVENTORY_LEVEL_UPDATED,
])
const RESERVATION_EVENTS = new Set<string>([
  InventoryEvents.RESERVATION_ITEM_CREATED,
  InventoryEvents.RESERVATION_ITEM_UPDATED,
])
const PRICE_EVENTS = new Set<string>([PricingEvents.PRICE_CREATED, PricingEvents.PRICE_UPDATED])
const PRICE_LIST_EVENTS = new Set<string>([
  PricingEvents.PRICE_LIST_CREATED,
  PricingEvents.PRICE_LIST_UPDATED,
])

/**
 * Stock and price changes. Ids are buffered and resolved to products in
 * batches, so a bulk ERP sync turns into a few index writes. Deleted rows
 * can't be traced back to a product; the nightly reconcile covers them.
 */
export default async function searchBranchStockHandler({
  event,
  container,
}: SubscriberArgs<StockOrPriceEventPayload>) {
  const id = event.data?.id ? [event.data.id] : []

  if (event.name === SearchEvents.BRANCH_STOCK_CHANGED) {
    enqueueSearchSync(container, "stock_product", Array.isArray(event.data?.ids) ? event.data.ids : [])
    enqueueSearchSync(
      container,
      "stock_variant",
      Array.isArray(event.data?.variant_ids) ? event.data.variant_ids : []
    )
    return
  }
  if (LEVEL_EVENTS.has(event.name)) {
    enqueueSearchSync(container, "inventory_level", id)
    return
  }
  if (RESERVATION_EVENTS.has(event.name)) {
    enqueueSearchSync(container, "reservation", id)
    return
  }
  if (PRICE_EVENTS.has(event.name)) {
    enqueueSearchSync(container, "price", id)
    return
  }
  if (PRICE_LIST_EVENTS.has(event.name)) {
    enqueueSearchSync(container, "price_list", id)
  }
}

export const config: SubscriberConfig = {
  event: [
    SearchEvents.BRANCH_STOCK_CHANGED,
    ...LEVEL_EVENTS,
    ...RESERVATION_EVENTS,
    ...PRICE_EVENTS,
    ...PRICE_LIST_EVENTS,
  ],
  context: {
    subscriberId: "search-branch-stock-handler",
  },
}
