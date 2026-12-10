import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules, SearchEvents } from "@mercurjs/types"

import type { SearchModuleService } from "../modules/search"
import {
  buildSuggestionEntitiesForSeller,
  syncSearchIndexWorkflow,
} from "../workflows/search"

type SellerOrEntityPayload = {
  id?: string
  seller_id?: string
}

export default async function searchEntitiesAndSellerHandler({
  event,
  container,
}: SubscriberArgs<SellerOrEntityPayload>) {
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

  const sellerId = event.data?.seller_id ?? event.data?.id
  if (!sellerId) {
    return
  }

  try {
    if (event.name === SearchEvents.ENTITIES_CHANGED) {
      const docs = await buildSuggestionEntitiesForSeller(container, sellerId)
      await search.replaceSuggestionEntitiesForSeller(sellerId, docs)
      return
    }

    if (event.name === "seller.suspended") {
      await search.deleteSellerDocuments(sellerId)
      return
    }

    // Re-index seller products + entities when unsuspended or status changes.
    await syncSearchIndexWorkflow(container).run({
      input: { seller_id: sellerId },
    })
  } catch (err) {
    logger.warn(
      `Search seller/entity sync failed for ${event.name} (${sellerId}): ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export const config: SubscriberConfig = {
  event: [
    SearchEvents.ENTITIES_CHANGED,
    SearchEvents.SELLER_STATUS_CHANGED,
    "seller.suspended",
    "seller.unsuspended",
  ],
  context: {
    subscriberId: "search-entities-and-seller-handler",
  },
}
