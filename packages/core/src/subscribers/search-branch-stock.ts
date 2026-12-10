import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules, SearchEvents } from "@mercurjs/types"

import type { SearchModuleService } from "../modules/search"
import { chunkArray, loadBranchStockDocumentsForProducts } from "../workflows/search"

type BranchStockEventPayload = {
  ids?: string[]
  variant_ids?: string[]
}

export default async function searchBranchStockHandler({
  event,
  container,
}: SubscriberArgs<BranchStockEventPayload>) {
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

  try {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
    const ids = new Set<string>(Array.isArray(event.data?.ids) ? event.data.ids : [])

    if (Array.isArray(event.data?.variant_ids) && event.data.variant_ids.length) {
      const { data } = await query.graph({
        entity: "variant",
        fields: ["product_id"],
        filters: { id: [...new Set(event.data.variant_ids)] },
      })
      for (const row of data as unknown as { product_id?: string | null }[]) {
        if (row.product_id) {
          ids.add(row.product_id)
        }
      }
    }

    const productIds = [...ids].filter(Boolean)
    if (!productIds.length) {
      return
    }

    for (const batch of chunkArray(productIds, 200)) {
      const stockDocs = await loadBranchStockDocumentsForProducts(container, batch)
      if (stockDocs.length) {
        for (const stockBatch of chunkArray(stockDocs, 500)) {
          await search.upsertBranchStock(stockBatch)
        }
      }
    }
  } catch (err) {
    logger.warn(
      `Search branch stock sync failed: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export const config: SubscriberConfig = {
  event: [SearchEvents.BRANCH_STOCK_CHANGED],
  context: {
    subscriberId: "search-branch-stock-handler",
  },
}
