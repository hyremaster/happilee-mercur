import { ILockingModule, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MercurModules, SearchBranchStockDocument } from "@mercurjs/types"

import type { SearchModuleService } from "../../../modules/search"
import {
  buildSuggestionEntitiesForSeller,
  chunkArray,
  loadAndTransformSearchProducts,
} from "../utils/transform-products"

export interface SyncSearchIndexInput {
  /** If set, re-indexes only this seller. If omitted, performs a full zero-downtime alias swap. */
  seller_id?: string
}

export interface SyncSearchIndexOutput {
  indexed_products: number
  indexed_stock_rows: number
  indexed_entities: number
  swapped_collection: string | null
  skipped_reason?: string
}

const CHUNK_SIZE = 200
const LOCK_TTL_SECONDS = 15 * 60

export const syncSearchIndexStep = createStep(
  "sync-search-index-step",
  async (input: SyncSearchIndexInput, { container }) => {
    const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
    if (!search.isEnabled()) {
      return new StepResponse<SyncSearchIndexOutput>({
        indexed_products: 0,
        indexed_stock_rows: 0,
        indexed_entities: 0,
        swapped_collection: null,
        skipped_reason: "Typesense search is not configured.",
      })
    }

    const locking = container.resolve<ILockingModule>(Modules.LOCKING)
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
    const lockKey = `search:reindex:${input.seller_id ?? "all"}`
    const ownerId = `${lockKey}:${Date.now()}:${Math.random().toString(36).slice(2)}`

    try {
      await locking.acquire(lockKey, { ownerId, expire: LOCK_TTL_SECONDS })
    } catch {
      return new StepResponse<SyncSearchIndexOutput>({
        indexed_products: 0,
        indexed_stock_rows: 0,
        indexed_entities: 0,
        swapped_collection: null,
        skipped_reason: "A search re-index is already running.",
      })
    }

    try {
      await search.ensureCollections()

      if (input.seller_id) {
        const sellerId = input.seller_id
        const { data: links } = await query.graph({
          entity: "product_seller",
          fields: ["product_id"],
          filters: { seller_id: sellerId },
        })
        const sellerProductIds = (links as unknown as { product_id: string }[]).map(
          (l) => l.product_id
        )

        // Wipe this seller's previous index rows cleanly before writing published ones.
        await search.deleteSellerDocuments(sellerId)

        let indexedProducts = 0
        let indexedStockRows = 0
        for (const batch of chunkArray(sellerProductIds, CHUNK_SIZE)) {
          const { productDocs, stockDocs } = await loadAndTransformSearchProducts(
            container,
            batch
          )
          if (productDocs.length) {
            const res = await search.upsertProducts(productDocs)
            indexedProducts += res.imported
          }
          if (stockDocs.length) {
            const res = await search.upsertBranchStock(stockDocs)
            indexedStockRows += res.imported
          }
        }

        const entities = await buildSuggestionEntitiesForSeller(container, sellerId)
        await search.replaceSuggestionEntitiesForSeller(sellerId, entities)
        await search.syncSellerSynonymsToEngine(sellerId)
        await search.syncSellerOverridesToEngine(sellerId)

        return new StepResponse<SyncSearchIndexOutput>({
          indexed_products: indexedProducts,
          indexed_stock_rows: indexedStockRows,
          indexed_entities: entities.length,
          swapped_collection: null,
        })
      }

      // Full marketplace zero-downtime re-index with collection alias swap.
      const nextCollection = await search.createNextProductsCollection()
      const { data: allPublished } = await query.graph({
        entity: "product",
        fields: ["id"],
        filters: { status: ProductStatus.PUBLISHED },
      })
      const publishedIds = (allPublished as unknown as { id: string }[]).map((p) => p.id)

      let indexedProducts = 0
      const pendingStockDocs: SearchBranchStockDocument[] = []
      const sellerIds = new Set<string>()

      for (const batch of chunkArray(publishedIds, CHUNK_SIZE)) {
        const { productDocs, stockDocs } = await loadAndTransformSearchProducts(
          container,
          batch
        )
        for (const doc of productDocs) {
          sellerIds.add(doc.seller_id)
        }
        if (productDocs.length) {
          const res = await search.upsertProducts(productDocs, nextCollection)
          indexedProducts += res.imported
        }
        pendingStockDocs.push(...stockDocs)
      }

      await search.swapProductsAlias(nextCollection)

      let indexedStockRows = 0
      for (const stockBatch of chunkArray(pendingStockDocs, 500)) {
        const res = await search.upsertBranchStock(stockBatch)
        indexedStockRows += res.imported
      }

      let indexedEntities = 0
      for (const sellerId of sellerIds) {
        const entities = await buildSuggestionEntitiesForSeller(container, sellerId)
        await search.replaceSuggestionEntitiesForSeller(sellerId, entities)
        indexedEntities += entities.length
        await search.syncSellerSynonymsToEngine(sellerId)
        await search.syncSellerOverridesToEngine(sellerId)
      }

      return new StepResponse<SyncSearchIndexOutput>({
        indexed_products: indexedProducts,
        indexed_stock_rows: indexedStockRows,
        indexed_entities: indexedEntities,
        swapped_collection: nextCollection,
      })
    } finally {
      await locking.release(lockKey, { ownerId }).catch(() => {})
    }
  }
)

export const syncSearchIndexWorkflow = createWorkflow(
  "sync-search-index-workflow",
  (input: SyncSearchIndexInput) => {
    const result = syncSearchIndexStep(input)
    return new WorkflowResponse(result)
  }
)
