import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules, SearchEvents } from "@mercurjs/types"

import type { SearchModuleService } from "../modules/search"
import { SellerWorkflowEvents } from "../workflows/events"
import {
  buildSuggestionEntitiesForSeller,
  syncSearchIndexWorkflow,
} from "../workflows/search"

type SellerOrEntityPayload = {
  id?: string
  seller_id?: string
}

/** Events after which a store's documents are rebuilt (or removed if it isn't open). */
const REINDEX_EVENTS = new Set<string>([
  SearchEvents.SELLER_REINDEX_REQUESTED,
  SearchEvents.SELLER_STATUS_CHANGED,
  SellerWorkflowEvents.APPROVED,
  SellerWorkflowEvents.UNSUSPENDED,
  SellerWorkflowEvents.UNTERMINATED,
])
const REMOVE_EVENTS = new Set<string>([
  SellerWorkflowEvents.SUSPENDED,
  SellerWorkflowEvents.TERMINATED,
  SellerWorkflowEvents.DELETED,
])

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

  try {
    if (event.name === SearchEvents.FULL_REINDEX_REQUESTED) {
      const { result } = await syncSearchIndexWorkflow(container).run({ input: {} })
      logger.info(`[search] full re-index: ${JSON.stringify(result)}`)
      return
    }

    const sellerId = event.data?.seller_id ?? event.data?.id
    if (!sellerId) {
      return
    }

    if (event.name === SearchEvents.ENTITIES_CHANGED) {
      const docs = await buildSuggestionEntitiesForSeller(container, sellerId)
      await search.replaceSuggestionEntitiesForSeller(sellerId, docs)
      return
    }
    if (REMOVE_EVENTS.has(event.name)) {
      await search.deleteSellerDocuments(sellerId)
      return
    }
    if (REINDEX_EVENTS.has(event.name)) {
      await syncSearchIndexWorkflow(container).run({ input: { seller_id: sellerId } })
    }
  } catch (err) {
    logger.warn(
      `Search seller/entity sync failed for ${event.name}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export const config: SubscriberConfig = {
  event: [
    SearchEvents.ENTITIES_CHANGED,
    SearchEvents.FULL_REINDEX_REQUESTED,
    ...REINDEX_EVENTS,
    ...REMOVE_EVENTS,
  ],
  context: {
    subscriberId: "search-entities-and-seller-handler",
  },
}
