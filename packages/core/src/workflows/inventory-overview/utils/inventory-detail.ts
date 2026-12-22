import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  MercurModules,
  type InventoryBranchDetail,
  type InventoryHeldOrder,
  type InventoryOverviewDetail,
} from "@mercurjs/types"

import type VariantAvailabilityModuleService from "../../../modules/variant-availability/service"
import { isBranchOffActive } from "../../../modules/variant-availability/utils/branch-availability"
import { isVariantAvailable } from "../../../modules/variant-availability/utils/is-variant-available"
import { branchStock, loadItemVariants, loadLevels, stockTotals, type Branch } from "./inventory-overview"

const MAX_HELD_ORDERS = 100

/** One item: stock and the on-sale switch at each branch, and the orders holding stock. */
export async function loadInventoryDetail(
  container: MedusaContainer,
  sellerId: string,
  itemId: string,
  branches: Branch[]
): Promise<InventoryOverviewDetail | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [{ data: items }, levels, variants] = await Promise.all([
    query.graph({ entity: "inventory_item", fields: ["id", "title", "sku", "thumbnail"], filters: { id: itemId } }),
    loadLevels(container, [itemId], branches),
    loadItemVariants(container, [itemId]),
  ])
  const item = items[0]
  if (!item) return null

  const variantIds = [...new Set(variants.map((v) => v.variant_id))]
  const locationIds = branches.map((b) => b.id)
  const [off, storeWide, synced, heldOrders] = await Promise.all([
    branchesSwitchedOff(container, variantIds, locationIds),
    isOnStoreWide(container, variantIds),
    syncedBranches(container, sellerId, variantIds),
    loadHeldOrders(container, sellerId, itemId, locationIds),
  ])
  const details = branches.map((branch): InventoryBranchDetail => {
    const level = levels.get(`${itemId}:${branch.id}`)
    return {
      ...branchStock(branch, level),
      is_kept: !!level,
      is_synced: synced.has(branch.id),
      is_available: !off.has(branch.id),
    }
  })
  const [product] = variants
  const oneProduct = !!product && variants.every((v) => v.product_id === product.product_id)
  return {
    id: item.id,
    title: item.title ?? item.sku ?? "",
    sku: item.sku ?? null,
    thumbnail: item.thumbnail ?? product?.thumbnail ?? null,
    product: oneProduct
      ? { id: product.product_id, title: product.title, is_live: product.status === "published" }
      : null,
    variant_ids: variantIds,
    is_available: storeWide,
    branches: details,
    ...stockTotals(details),
    held_orders: heldOrders,
  }
}

/** Branches where any of the variants is switched off now. */
async function branchesSwitchedOff(
  container: MedusaContainer,
  variantIds: string[],
  locationIds: string[]
): Promise<Set<string>> {
  if (!variantIds.length || !locationIds.length) return new Set()
  const rows = await container
    .resolve<VariantAvailabilityModuleService>(MercurModules.VARIANT_AVAILABILITY)
    .listVariantLocationAvailabilities({ variant_id: variantIds, stock_location_id: locationIds }, { take: null })
  const now = new Date()
  return new Set(rows.filter((row) => isBranchOffActive(row, now)).map((row) => row.stock_location_id))
}

type VariantState = {
  variant_availability?: { is_available?: boolean | null; unavailable_until?: Date | string | null } | null
}

async function isOnStoreWide(container: MedusaContainer, variantIds: string[]): Promise<boolean> {
  if (!variantIds.length) return true
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id", "variant_availability.is_available", "variant_availability.unavailable_until"],
    filters: { id: variantIds },
  })
  const now = new Date()
  return (data as VariantState[]).every((v) => isVariantAvailable(v.variant_availability, now))
}

/** Branches whose count of these variants is written by a connected POS. */
async function syncedBranches(
  container: MedusaContainer,
  sellerId: string,
  variantIds: string[]
): Promise<Set<string>> {
  if (!variantIds.length) return new Set()
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await knex.raw(
    `select distinct il.synced_stock_location_id as location_id
     from integration_external_item i
     join store_integration si on si.seller_id = i.seller_id and si.provider_id = i.provider_id
       and si.deleted_at is null and si.is_enabled
     join integration_external_item_location il on il.seller_id = i.seller_id and il.provider_id = i.provider_id
       and il.item_external_id = i.external_id and il.deleted_at is null
     where i.seller_id = :seller and i.variant_id = any(:variants) and i.deleted_at is null
       and il.synced_stock is not null and il.synced_stock_location_id is not null`,
    { seller: sellerId, variants: variantIds }
  )
  return new Set((rows as { location_id: string }[]).map((r) => r.location_id))
}

async function loadHeldOrders(
  container: MedusaContainer,
  sellerId: string,
  itemId: string,
  locationIds: string[]
): Promise<InventoryHeldOrder[]> {
  if (!locationIds.length) return []
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await knex.raw(
    `select r.id, r.location_id, r.quantity, r.description, o.id as order_id, o.display_id
     from reservation_item r
     left join lateral (
       select o.id, o.display_id from order_item oi
       join "order" o on o.id = oi.order_id and o.version = oi.version and o.deleted_at is null
       join order_order_seller_seller os on os.order_id = o.id and os.seller_id = :seller and os.deleted_at is null
       where oi.item_id = r.line_item_id and oi.deleted_at is null
       limit 1
     ) o on true
     where r.inventory_item_id = :item and r.location_id = any(:locations) and r.deleted_at is null
     order by r.created_at desc, r.id
     limit ${MAX_HELD_ORDERS}`,
    { seller: sellerId, item: itemId, locations: locationIds }
  )
  return rows.map(
    (r: Record<string, unknown>): InventoryHeldOrder => ({
      id: String(r.id),
      order_id: (r.order_id as string | null) ?? null,
      display_id: r.display_id === null || r.display_id === undefined ? null : Number(r.display_id),
      location_id: String(r.location_id),
      quantity: Number(r.quantity),
      description: (r.description as string | null) ?? null,
    })
  )
}
