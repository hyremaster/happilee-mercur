import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, ProductEvents } from "@medusajs/framework/utils"
import { SearchEvents } from "@mercurjs/types"

import { enqueueSearchSync } from "../workflows/search"

type ProductEventPayload = {
  id?: string
  ids?: string[]
  variant_ids?: string[]
}

const DELETE_EVENTS = new Set<string>([
  "product.deleted",
  ProductEvents.PRODUCT_DELETED,
  SearchEvents.PRODUCTS_DELETED,
])

const VARIANT_EVENTS = new Set<string>([
  ProductEvents.PRODUCT_VARIANT_CREATED,
  ProductEvents.PRODUCT_VARIANT_UPDATED,
  ProductEvents.PRODUCT_VARIANT_DELETED,
])

/** Products in a renamed category or collection (their documents embed the name). */
async function productIdsInGroup(
  query: RemoteQueryFunction,
  entity: "product_category" | "product_collection",
  id: string
): Promise<string[]> {
  const { data } = await query.graph({
    entity,
    fields: ["products.id"],
    filters: { id },
  })
  const rows = data as unknown as { products?: { id?: string | null }[] | null }[]
  return (rows[0]?.products ?? [])
    .map((p) => p.id)
    .filter((pid): pid is string => typeof pid === "string" && pid.length > 0)
}

export default async function searchProductEventsHandler({
  event,
  container,
}: SubscriberArgs<ProductEventPayload>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const ids = [
    ...(event.data?.id ? [event.data.id] : []),
    ...(Array.isArray(event.data?.ids) ? event.data.ids : []),
  ]
  const variantIds = Array.isArray(event.data?.variant_ids) ? event.data.variant_ids : []

  try {
    if (event.name === ProductEvents.PRODUCT_CATEGORY_UPDATED && event.data?.id) {
      const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
      enqueueSearchSync(
        container,
        "product",
        await productIdsInGroup(query, "product_category", event.data.id)
      )
      return
    }
    if (event.name === ProductEvents.PRODUCT_COLLECTION_UPDATED && event.data?.id) {
      const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
      enqueueSearchSync(
        container,
        "product",
        await productIdsInGroup(query, "product_collection", event.data.id)
      )
      return
    }
    if (VARIANT_EVENTS.has(event.name)) {
      // A deleted variant can't be looked up; the product event that follows covers it.
      enqueueSearchSync(container, "variant", ids)
      return
    }
    if (DELETE_EVENTS.has(event.name)) {
      enqueueSearchSync(container, "product_deleted", ids)
      return
    }
    enqueueSearchSync(container, "product", ids)
    enqueueSearchSync(container, "variant", variantIds)
  } catch (err) {
    // Search must never break catalogue or ERP workflows.
    logger.warn(
      `Search sync failed for event ${event.name}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export const config: SubscriberConfig = {
  event: [
    // Workflow events and the product module's own events (both fire).
    "product.created",
    "product.updated",
    "product.deleted",
    ProductEvents.PRODUCT_CREATED,
    ProductEvents.PRODUCT_UPDATED,
    ProductEvents.PRODUCT_DELETED,
    ProductEvents.PRODUCT_VARIANT_CREATED,
    ProductEvents.PRODUCT_VARIANT_UPDATED,
    ProductEvents.PRODUCT_VARIANT_DELETED,
    ProductEvents.PRODUCT_CATEGORY_UPDATED,
    ProductEvents.PRODUCT_COLLECTION_UPDATED,
    SearchEvents.PRODUCTS_CHANGED,
    SearchEvents.PRODUCTS_DELETED,
  ],
  context: {
    subscriberId: "search-product-events-handler",
  },
}
