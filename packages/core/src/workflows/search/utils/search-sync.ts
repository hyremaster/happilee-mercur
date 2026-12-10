import { Logger, MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../modules/search"
import {
  buildSuggestionEntitiesForSeller,
  chunkArray,
  loadAndTransformSearchProducts,
  loadBranchStockDocumentsForProducts,
} from "./transform-products"

const BATCH = 200

function resolveSearch(container: MedusaContainer): SearchModuleService | null {
  try {
    const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
    return search.isEnabled() ? search : null
  } catch {
    return null
  }
}

async function sellerIdsForProducts(
  container: MedusaContainer,
  productIds: string[]
): Promise<string[]> {
  if (!productIds.length) return []
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const out = new Set<string>()
  for (const batch of chunkArray(productIds, 500)) {
    const { data } = await query.graph({
      entity: "product_seller",
      fields: ["seller_id"],
      filters: { product_id: batch },
    })
    for (const row of data as unknown as { seller_id?: string | null }[]) {
      if (row.seller_id) out.add(row.seller_id)
    }
  }
  return [...out]
}

/**
 * Re-index products: upsert the ones that can be sold, remove the rest
 * (draft, deleted, unpriced), and rebuild brand/category suggestions for
 * stores that lost products.
 */
export async function syncProductsToSearch(
  container: MedusaContainer,
  productIds: string[],
  options: { deleted?: boolean } = {}
): Promise<void> {
  const search = resolveSearch(container)
  const ids = [...new Set(productIds.filter(Boolean))]
  if (!search || !ids.length) return

  const removed: string[] = []
  for (const batch of chunkArray(ids, BATCH)) {
    if (options.deleted) {
      await search.deleteProducts(batch)
      removed.push(...batch)
      continue
    }
    const { productDocs, stockDocs, skippedIds } = await loadAndTransformSearchProducts(
      container,
      batch
    )
    await search.upsertProducts(productDocs)
    await search.upsertBranchStock(stockDocs)
    if (skippedIds.length) {
      await search.deleteProducts(skippedIds)
      removed.push(...skippedIds)
    }
  }

  // Deleted products have no seller link left; the nightly reconcile fixes their counts.
  for (const sellerId of await sellerIdsForProducts(container, removed)) {
    const entities = await buildSuggestionEntitiesForSeller(container, sellerId)
    await search.replaceSuggestionEntitiesForSeller(sellerId, entities)
  }
}

/** Refresh branch stock rows and the product-level in-stock flag. */
export async function syncStockToSearch(
  container: MedusaContainer,
  productIds: string[]
): Promise<void> {
  const search = resolveSearch(container)
  const ids = [...new Set(productIds.filter(Boolean))]
  if (!search || !ids.length) return

  for (const batch of chunkArray(ids, BATCH)) {
    const { stockDocs, productStock } = await loadBranchStockDocumentsForProducts(
      container,
      batch
    )
    await search.upsertBranchStock(stockDocs)
    await search.updateProductFields(productStock)
  }
}

// ---------------------------------------------------------------------------
// Id resolution for Medusa module events (payload `{ id }` of the changed row)
// ---------------------------------------------------------------------------

export async function productIdsFromVariants(
  container: MedusaContainer,
  variantIds: string[]
): Promise<string[]> {
  if (!variantIds.length) return []
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const out = new Set<string>()
  for (const batch of chunkArray([...new Set(variantIds)], 500)) {
    const { data } = await query.graph({
      entity: "variant",
      fields: ["product_id"],
      filters: { id: batch },
    })
    for (const v of data as unknown as { product_id?: string | null }[]) {
      if (v.product_id) out.add(v.product_id)
    }
  }
  return [...out]
}

export async function productIdsFromInventoryItems(
  container: MedusaContainer,
  inventoryItemIds: string[]
): Promise<string[]> {
  if (!inventoryItemIds.length) return []
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const out = new Set<string>()
  for (const batch of chunkArray([...new Set(inventoryItemIds)], 500)) {
    const { data } = await query.graph({
      entity: "inventory_item",
      fields: ["id", "variants.product_id"],
      filters: { id: batch },
    })
    for (const item of data as unknown as { variants?: { product_id?: string | null }[] }[]) {
      for (const v of item.variants ?? []) {
        if (v.product_id) out.add(v.product_id)
      }
    }
  }
  return [...out]
}

async function inventoryItemIdsFrom(
  container: MedusaContainer,
  entity: "inventory_level" | "reservation_item",
  ids: string[]
): Promise<string[]> {
  if (!ids.length) return []
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const out = new Set<string>()
  for (const batch of chunkArray([...new Set(ids)], 500)) {
    const { data } = await query.graph({
      entity,
      fields: ["inventory_item_id"],
      filters: { id: batch },
    })
    for (const row of data as unknown as { inventory_item_id?: string | null }[]) {
      if (row.inventory_item_id) out.add(row.inventory_item_id)
    }
  }
  return [...out]
}

async function productIdsFromPrices(
  container: MedusaContainer,
  priceIds: string[],
  priceListIds: string[]
): Promise<string[]> {
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const priceSetIds = new Set<string>()
  const collect = async (filters: Record<string, string[]>) => {
    const { data } = await query.graph({ entity: "price", fields: ["price_set_id"], filters })
    for (const p of data as unknown as { price_set_id?: string | null }[]) {
      if (p.price_set_id) priceSetIds.add(p.price_set_id)
    }
  }
  for (const batch of chunkArray([...new Set(priceIds)], 500)) {
    await collect({ id: batch })
  }
  for (const batch of chunkArray([...new Set(priceListIds)], 50)) {
    await collect({ price_list_id: batch })
  }
  const out = new Set<string>()
  for (const batch of chunkArray([...priceSetIds], 500)) {
    const { data } = await query.graph({
      entity: "price_set",
      fields: ["id", "variant.product_id"],
      filters: { id: batch },
    })
    for (const ps of data as unknown as { variant?: { product_id?: string | null } | null }[]) {
      if (ps.variant?.product_id) out.add(ps.variant.product_id)
    }
  }
  return [...out]
}

// ---------------------------------------------------------------------------
// Debounced buffer: bulk syncs emit thousands of events; collapse them into a
// few batched index writes. Lost on process exit; the nightly reconcile and
// the re-index catch-up cover that.
// ---------------------------------------------------------------------------

export type SearchSyncKind =
  | "product"
  | "product_deleted"
  | "variant"
  | "price"
  | "price_list"
  | "stock_product"
  | "stock_variant"
  | "inventory_level"
  | "reservation"

const FLUSH_DELAY_MS = 2000
const FLUSH_SIZE = 2000

type BufferState = {
  container: MedusaContainer | null
  pending: Map<SearchSyncKind, Set<string>>
  timer: ReturnType<typeof setTimeout> | null
  flushing: Promise<void> | null
}

const state: BufferState = {
  container: null,
  pending: new Map(),
  timer: null,
  flushing: null,
}

function pendingSize(): number {
  let n = 0
  for (const set of state.pending.values()) n += set.size
  return n
}

export function enqueueSearchSync(
  container: MedusaContainer,
  kind: SearchSyncKind,
  ids: string[]
): void {
  const clean = ids.filter((id) => typeof id === "string" && id.length > 0)
  if (!clean.length || !resolveSearch(container)) return
  state.container = container
  const set = state.pending.get(kind) ?? new Set<string>()
  clean.forEach((id) => set.add(id))
  state.pending.set(kind, set)

  if (pendingSize() >= FLUSH_SIZE) {
    void flushSearchSync()
    return
  }
  if (!state.timer) {
    state.timer = setTimeout(() => {
      state.timer = null
      void flushSearchSync()
    }, FLUSH_DELAY_MS)
    state.timer.unref?.()
  }
}

/** Process everything queued so far. Safe to call concurrently. */
export async function flushSearchSync(): Promise<void> {
  if (state.flushing) {
    await state.flushing
    if (!pendingSize()) return
  }
  const container = state.container
  if (!container || !pendingSize()) return

  const take = (kind: SearchSyncKind) => {
    const ids = [...(state.pending.get(kind) ?? [])]
    state.pending.delete(kind)
    return ids
  }
  const batch = {
    product: take("product"),
    deleted: take("product_deleted"),
    variant: take("variant"),
    price: take("price"),
    priceList: take("price_list"),
    stockProduct: take("stock_product"),
    stockVariant: take("stock_variant"),
    level: take("inventory_level"),
    reservation: take("reservation"),
  }

  state.flushing = (async () => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    try {
      const deleted = new Set(batch.deleted)
      const full = new Set<string>(batch.product)
      ;(await productIdsFromVariants(container, batch.variant)).forEach((id) => full.add(id))
      ;(await productIdsFromPrices(container, batch.price, batch.priceList)).forEach((id) =>
        full.add(id)
      )
      deleted.forEach((id) => full.delete(id))

      const stock = new Set<string>(batch.stockProduct)
      ;(await productIdsFromVariants(container, batch.stockVariant)).forEach((id) => stock.add(id))
      const itemIds = [
        ...(await inventoryItemIdsFrom(container, "inventory_level", batch.level)),
        ...(await inventoryItemIdsFrom(container, "reservation_item", batch.reservation)),
      ]
      ;(await productIdsFromInventoryItems(container, itemIds)).forEach((id) => stock.add(id))
      // A full re-index of a product already rewrites its stock.
      full.forEach((id) => stock.delete(id))
      deleted.forEach((id) => stock.delete(id))

      await syncProductsToSearch(container, [...deleted], { deleted: true })
      await syncProductsToSearch(container, [...full])
      await syncStockToSearch(container, [...stock])
    } catch (err) {
      // Search must never break catalogue, order or ERP flows.
      logger.warn(
        `[search] index sync failed: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  })()

  try {
    await state.flushing
  } finally {
    state.flushing = null
  }
  if (pendingSize()) {
    void flushSearchSync()
  }
}
