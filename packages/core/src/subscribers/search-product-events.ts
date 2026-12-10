import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules, SearchEvents } from "@mercurjs/types"

import type { SearchModuleService } from "../modules/search"
import {
  chunkArray,
  loadAndTransformSearchProducts,
  partitionProductStatuses,
} from "../workflows/search"

type ProductEventPayload = {
  id?: string
  ids?: string[]
  variant_ids?: string[]
}

async function resolveProductIdsFromVariants(
  query: RemoteQueryFunction,
  variantIds: string[]
): Promise<string[]> {
  if (!variantIds.length) {
    return []
  }
  const { data } = await query.graph({
    entity: "variant",
    fields: ["product_id"],
    filters: { id: [...new Set(variantIds)] },
  })
  return [
    ...new Set(
      (data as unknown as { product_id?: string | null }[])
        .map((v) => v.product_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ]
}

export default async function searchProductEventsHandler({
  event,
  container,
}: SubscriberArgs<ProductEventPayload>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  let search: SearchModuleService
  try {
    search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
  } catch {
    return
  }

  if (!search.isEnabled()) {
    return
  }

  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const rawIds = [
    ...(event.data?.id ? [event.data.id] : []),
    ...(Array.isArray(event.data?.ids) ? event.data.ids : []),
  ]
  const variantIds = Array.isArray(event.data?.variant_ids) ? event.data.variant_ids : []

  try {
    const resolvedFromVariants = await resolveProductIdsFromVariants(query, variantIds)
    const productIds = [...new Set([...rawIds, ...resolvedFromVariants].filter(Boolean))]
    if (!productIds.length) {
      return
    }

    const isDelete =
      event.name === "product.deleted" ||
      event.name === "product.product.deleted" ||
      event.name === SearchEvents.PRODUCTS_DELETED

    if (isDelete) {
      for (const batch of chunkArray(productIds, 200)) {
        await search.deleteProducts(batch)
      }
      return
    }

    for (const batch of chunkArray(productIds, 200)) {
      const { published, nonPublished } = await partitionProductStatuses(container, batch)
      if (nonPublished.length) {
        await search.deleteProducts(nonPublished)
      }
      if (published.length) {
        const { productDocs, stockDocs } = await loadAndTransformSearchProducts(
          container,
          published
        )
        if (productDocs.length) {
          await search.upsertProducts(productDocs)
        }
        if (stockDocs.length) {
          await search.upsertBranchStock(stockDocs)
        }
      }
    }
  } catch (err) {
    // Non-fatal: search sync failures must never roll back or break catalog/ERP workflows.
    logger.warn(
      `Search sync failed for event ${event.name}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export const config: SubscriberConfig = {
  event: [
    "product.created",
    "product.updated",
    "product.deleted",
    "product.product.created",
    "product.product.updated",
    "product.product.deleted",
    SearchEvents.PRODUCTS_CHANGED,
    SearchEvents.PRODUCTS_DELETED,
  ],
  context: {
    subscriberId: "search-product-events-handler",
  },
}
