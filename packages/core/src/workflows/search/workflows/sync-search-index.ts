import {
  ILockingModule,
  Logger,
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MercurModules, SellerStatus } from "@mercurjs/types"

import type { SearchModuleService } from "../../../modules/search"
import {
  buildSuggestionEntitiesForSeller,
  chunkArray,
  loadAndTransformSearchProducts,
} from "../utils/transform-products"

export interface SyncSearchIndexInput {
  /** If set, re-indexes only this seller. If omitted, performs a full zero-downtime swap. */
  seller_id?: string
}

export interface SyncSearchIndexOutput {
  indexed_products: number
  indexed_stock_rows: number
  indexed_entities: number
  failed_documents: number
  swapped_collection: string | null
  skipped_reason?: string
}

const CHUNK_SIZE = 200
/** One lock for every re-index, so a store re-index never races a full swap. */
export const SEARCH_REINDEX_LOCK_KEY = "search:reindex"
const LOCK_TTL_SECONDS = 10 * 60
const LOCK_RENEW_MS = 2 * 60 * 1000
/** A full re-index aborts before switching if more than this share of documents failed. */
const MAX_FAILED_RATIO = 0.01
/** Old collections stay this long after a switch, past every process's alias cache. */
const DROP_PREVIOUS_AFTER_MS = 90_000
/** How long a store re-index waits for a running re-index before giving up. */
const SELLER_LOCK_WAIT_MS = 30 * 60 * 1000

const emptyOutput = (skipped_reason?: string): SyncSearchIndexOutput => ({
  indexed_products: 0,
  indexed_stock_rows: 0,
  indexed_entities: 0,
  failed_documents: 0,
  swapped_collection: null,
  ...(skipped_reason ? { skipped_reason } : {}),
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Hold the shared re-index lock while `job` runs, renewing it so long runs
 * (16k SKUs x 10 branches) don't lose it. `waitMs` 0 means skip when busy.
 */
async function withReindexLock<T>(
  container: MedusaContainer,
  waitMs: number,
  job: () => Promise<T>
): Promise<{ ran: true; value: T } | { ran: false }> {
  const locking = container.resolve<ILockingModule>(Modules.LOCKING)
  const ownerId = `${SEARCH_REINDEX_LOCK_KEY}:${Date.now()}:${Math.random().toString(36).slice(2)}`
  const deadline = Date.now() + waitMs

  for (;;) {
    try {
      await locking.acquire(SEARCH_REINDEX_LOCK_KEY, { ownerId, expire: LOCK_TTL_SECONDS })
      break
    } catch {
      if (Date.now() >= deadline) {
        return { ran: false }
      }
      await sleep(5000)
    }
  }

  // Re-acquiring with the same owner extends the expiry.
  const renew = setInterval(() => {
    locking
      .acquire(SEARCH_REINDEX_LOCK_KEY, { ownerId, expire: LOCK_TTL_SECONDS })
      .catch(() => undefined)
  }, LOCK_RENEW_MS)
  renew.unref?.()

  try {
    return { ran: true, value: await job() }
  } finally {
    clearInterval(renew)
    await locking.release(SEARCH_REINDEX_LOCK_KEY, { ownerId }).catch(() => undefined)
  }
}

async function reindexSeller(
  container: MedusaContainer,
  sellerId: string
): Promise<SyncSearchIndexOutput> {
  const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  await search.ensureCollections()

  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "status"],
    filters: { id: sellerId },
  })
  const seller = (sellers as unknown as { id: string; status?: string | null }[])[0]
  if (!seller || seller.status !== SellerStatus.OPEN) {
    // Not open (or gone): nothing of this store should be searchable.
    await search.deleteSellerDocuments(sellerId)
    await search.replaceSuggestionEntitiesForSeller(sellerId, [])
    return emptyOutput(seller ? `Store is ${seller.status}; its documents were removed.` : "Store not found.")
  }

  const { data: links } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: sellerId },
  })
  const productIds = (links as unknown as { product_id: string }[]).map((l) => l.product_id)

  // Upsert first, then remove what wasn't rewritten: the store never goes empty.
  const startedAt = Math.floor(Date.now() / 1000)
  const out = emptyOutput()
  for (const batch of chunkArray(productIds, CHUNK_SIZE)) {
    const { productDocs, stockDocs } = await loadAndTransformSearchProducts(container, batch, {
      indexedAt: startedAt,
    })
    const p = await search.upsertProducts(productDocs)
    const s = await search.upsertBranchStock(stockDocs)
    out.indexed_products += p.imported
    out.indexed_stock_rows += s.imported
    out.failed_documents += p.failed + s.failed
  }
  if (out.failed_documents === 0) {
    await search.deleteStaleSellerDocuments(sellerId, startedAt)
  }

  const entities = await buildSuggestionEntitiesForSeller(container, sellerId)
  await search.replaceSuggestionEntitiesForSeller(sellerId, entities)
  out.indexed_entities = entities.length
  return out
}

/** Product ids whose stock changed since `sinceSec` (inventory level updates). */
async function productIdsWithStockChangesSince(
  container: MedusaContainer,
  sinceSec: number
): Promise<string[]> {
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const { data: levels } = await query.graph({
    entity: "inventory_level",
    fields: ["inventory_item_id"],
    filters: { updated_at: { $gte: new Date(sinceSec * 1000) } },
  })
  const itemIds = [
    ...new Set(
      (levels as unknown as { inventory_item_id?: string | null }[])
        .map((l) => l.inventory_item_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ]
  const productIds = new Set<string>()
  for (const batch of chunkArray(itemIds, 500)) {
    const { data } = await query.graph({
      entity: "inventory_item",
      fields: ["id", "variants.product_id"],
      filters: { id: batch },
    })
    for (const item of data as unknown as { variants?: { product_id?: string | null }[] }[]) {
      for (const v of item.variants ?? []) {
        if (v.product_id) productIds.add(v.product_id)
      }
    }
  }
  return [...productIds]
}

async function reindexAll(container: MedusaContainer): Promise<SyncSearchIndexOutput> {
  const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  await search.ensureCollections()
  await search.sweepOrphanCollections().catch(() => [])

  const startedAt = Math.floor(Date.now() / 1000)
  const pair = await search.createNextCollectionPair()
  const out = emptyOutput()
  const sellerIds = new Set<string>()
  let attempted = 0

  let previous: { products: string; branchStock: string } | null
  try {
    const { data: published } = await query.graph({
      entity: "product",
      fields: ["id"],
      filters: { status: ProductStatus.PUBLISHED },
    })
    const ids = (published as unknown as { id: string }[]).map((p) => p.id)

    // Products and branch stock go into the new pair batch by batch (bounded memory),
    // so branch filters work the moment the alias switches.
    for (const batch of chunkArray(ids, CHUNK_SIZE)) {
      const { productDocs, stockDocs } = await loadAndTransformSearchProducts(container, batch, {
        indexedAt: startedAt,
      })
      productDocs.forEach((d) => sellerIds.add(d.seller_id))
      const p = await search.upsertProducts(productDocs, pair.products)
      const s = await search.upsertBranchStock(stockDocs, pair.branchStock)
      attempted += productDocs.length + stockDocs.length
      out.indexed_products += p.imported
      out.indexed_stock_rows += s.imported
      out.failed_documents += p.failed + s.failed
      if (p.errors.length || s.errors.length) {
        logger.warn(
          `[search] re-index import errors: ${[...p.errors, ...s.errors].slice(0, 3).join(" | ")}`
        )
      }
    }

    if (attempted > 0 && out.failed_documents / attempted > MAX_FAILED_RATIO) {
      throw new Error(
        `Search re-index aborted: ${out.failed_documents} of ${attempted} documents failed to import.`
      )
    }

    previous = await search.switchToCollectionPair(pair)
  } catch (err) {
    await search.dropCollectionPair(pair).catch(() => undefined)
    throw err
  }

  // Writes made during the build went to the old collections: redo them now.
  const caughtUp = new Set<string>()
  const { data: changed } = await query.graph({
    entity: "product",
    fields: ["id"],
    filters: { updated_at: { $gte: new Date(startedAt * 1000) } },
  })
  ;(changed as unknown as { id: string }[]).forEach((p) => caughtUp.add(p.id))
  ;(await productIdsWithStockChangesSince(container, startedAt).catch(() => [])).forEach((id) =>
    caughtUp.add(id)
  )
  for (const batch of chunkArray([...caughtUp], CHUNK_SIZE)) {
    const { productDocs, stockDocs, skippedIds } = await loadAndTransformSearchProducts(
      container,
      batch
    )
    await search.upsertProducts(productDocs)
    await search.upsertBranchStock(stockDocs)
    await search.deleteProducts(skippedIds)
    productDocs.forEach((d) => sellerIds.add(d.seller_id))
  }

  for (const sellerId of sellerIds) {
    const entities = await buildSuggestionEntitiesForSeller(container, sellerId)
    await search.replaceSuggestionEntitiesForSeller(sellerId, entities)
    out.indexed_entities += entities.length
  }

  if (previous) {
    const old = previous
    const timer = setTimeout(() => {
      search.dropCollectionPair(old).catch((e: unknown) => {
        logger.warn(`[search] could not drop ${old.products}: ${String(e)}`)
      })
    }, DROP_PREVIOUS_AFTER_MS)
    timer.unref?.()
  }

  out.swapped_collection = pair.products
  return out
}

export const syncSearchIndexStep = createStep(
  "sync-search-index-step",
  async (input: SyncSearchIndexInput, { container }) => {
    const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
    if (!search.isEnabled()) {
      return new StepResponse<SyncSearchIndexOutput>(
        emptyOutput("Typesense search is not configured.")
      )
    }

    const sellerId = input.seller_id
    const result = sellerId
      ? await withReindexLock(container, SELLER_LOCK_WAIT_MS, () =>
          reindexSeller(container, sellerId)
        )
      : await withReindexLock(container, 0, () => reindexAll(container))

    return new StepResponse<SyncSearchIndexOutput>(
      result.ran ? result.value : emptyOutput("A search re-index is already running.")
    )
  }
)

export const syncSearchIndexWorkflow = createWorkflow(
  "sync-search-index-workflow",
  (input: SyncSearchIndexInput) => {
    const result = syncSearchIndexStep(input)
    return new WorkflowResponse(result)
  }
)
