import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  IntegrationSyncRunStatus,
  IntegrationSyncStream,
  type InventoryCountSource,
  type InventoryOverviewCounts,
  type InventoryOverviewRow,
  type InventoryOverviewView,
  type ProductBranchStock,
} from "@mercurjs/types"

import { LOW_STOCK } from "../../product-overview"

export type Branch = { id: string; name: string }
export type InventoryScope = {
  branches: Branch[]
  /** Only items kept at one of these branches (one branch chosen, or a person limited to some). */
  keptOnly: boolean
}

const VIEW_WHERE: Record<InventoryOverviewView, string> = {
  all: "",
  low: "and b.low",
  out: "and b.out",
}

/** Every item the person may see, whether it matches the search, and whether a branch is low or out. */
const BASE = (scope: InventoryScope, search: boolean) => `
with lv as (
  select il.inventory_item_id,
    bool_or(il.stocked_quantity - il.reserved_quantity > 0 and il.stocked_quantity - il.reserved_quantity <= ${LOW_STOCK}) as low,
    bool_or(il.stocked_quantity - il.reserved_quantity <= 0) as out
  from inventory_level il
  where il.deleted_at is null and il.location_id = any(:branches)
  group by il.inventory_item_id
),
b as (
  select i.id, i.title, i.sku, i.thumbnail,
    ${search ? "(strpos(lower(coalesce(i.title, '')), :q) > 0 or strpos(lower(coalesce(i.sku, '')), :q) > 0)" : "true"} as matches,
    coalesce(lv.low, false) as low,
    coalesce(lv.out, true) as out
  from inventory_item i
  join inventory_inventory_item_seller_seller l on l.inventory_item_id = i.id and l.deleted_at is null
  ${scope.keptOnly ? "join" : "left join"} lv on lv.inventory_item_id = i.id
  where l.seller_id = :seller and i.deleted_at is null
)`

type ItemRow = { id: string; title: string | null; sku: string | null; thumbnail: string | null }

/** One page of items and the number in each tab. An item with no stock record anywhere counts as out. */
export async function pageInventoryOverview(
  container: MedusaContainer,
  sellerId: string,
  scope: InventoryScope,
  filter: { view: InventoryOverviewView; q?: string; limit: number; offset: number }
): Promise<{ rows: InventoryOverviewRow[]; count: number; counts: InventoryOverviewCounts }> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const q = (filter.q ?? "").trim().toLowerCase()
  const base = BASE(scope, !!q)
  const bindings = { seller: sellerId, branches: scope.branches.map((b) => b.id), ...(q ? { q } : {}) }

  const [{ rows: items }, { rows: totals }] = await Promise.all([
    knex.raw(
      `${base}
       select b.id, b.title, b.sku, b.thumbnail from b
       where b.matches ${VIEW_WHERE[filter.view]}
       order by lower(coalesce(b.title, b.sku, '')), b.id
       limit :limit offset :offset`,
      { ...bindings, limit: filter.limit, offset: filter.offset }
    ),
    knex.raw(
      `${base}
       select count(*) as total,
         count(*) filter (where b.matches) as "all",
         count(*) filter (where b.matches and b.low) as low,
         count(*) filter (where b.matches and b.out) as out
       from b`,
      bindings
    ),
  ])
  const views = { all: Number(totals[0].all), low: Number(totals[0].low), out: Number(totals[0].out) }
  return {
    rows: await toRows(container, items as ItemRow[], scope.branches),
    count: views[filter.view],
    counts: { total: Number(totals[0].total), views },
  }
}

async function toRows(
  container: MedusaContainer,
  items: ItemRow[],
  branches: Branch[]
): Promise<InventoryOverviewRow[]> {
  const ids = items.map((item) => item.id)
  const [levels, products] = await Promise.all([loadLevels(container, ids, branches), loadItemVariants(container, ids)])
  const photo = new Map<string, string>()
  for (const p of products) {
    if (p.thumbnail && !photo.has(p.inventory_item_id)) photo.set(p.inventory_item_id, p.thumbnail)
  }
  return items.map((item) => {
    const stock = branches.map((branch) => branchStock(branch, levels.get(`${item.id}:${branch.id}`)))
    return {
      id: item.id,
      title: item.title ?? item.sku ?? "",
      sku: item.sku,
      thumbnail: item.thumbnail ?? photo.get(item.id) ?? null,
      stock,
      ...stockTotals(stock),
    }
  })
}

export type Level = { stocked: number; reserved: number }

export const branchStock = (branch: Branch, level?: Level): ProductBranchStock => {
  const { stocked, reserved } = level ?? { stocked: 0, reserved: 0 }
  return { location_id: branch.id, name: branch.name, stocked, reserved, available: Math.max(stocked - reserved, 0) }
}

export const stockTotals = (stock: ProductBranchStock[]) => ({
  stocked_total: stock.reduce((sum, s) => sum + s.stocked, 0),
  reserved_total: stock.reduce((sum, s) => sum + s.reserved, 0),
  available_total: stock.reduce((sum, s) => sum + s.available, 0),
})

/** Stock records by `item:branch`. */
export async function loadLevels(
  container: MedusaContainer,
  itemIds: string[],
  branches: Branch[]
): Promise<Map<string, Level>> {
  if (!itemIds.length || !branches.length) return new Map()
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "inventory_level",
    fields: ["inventory_item_id", "location_id", "stocked_quantity", "reserved_quantity"],
    filters: { inventory_item_id: itemIds, location_id: branches.map((b) => b.id) },
  })
  return new Map(
    data.map((l) => [
      `${l.inventory_item_id}:${l.location_id}`,
      { stocked: Number(l.stocked_quantity), reserved: Number(l.reserved_quantity) },
    ])
  )
}

export type ItemVariant = {
  inventory_item_id: string
  variant_id: string
  product_id: string
  title: string
  status: string
  thumbnail: string | null
}

/** The variants (and their products) that sell these items. */
export async function loadItemVariants(container: MedusaContainer, itemIds: string[]): Promise<ItemVariant[]> {
  if (!itemIds.length) return []
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await knex.raw(
    `select vi.inventory_item_id, pv.id as variant_id, p.id as product_id, p.title, p.status, p.thumbnail
     from product_variant_inventory_item vi
     join product_variant pv on pv.id = vi.variant_id and pv.deleted_at is null
     join product p on p.id = pv.product_id and p.deleted_at is null
     where vi.inventory_item_id = any(:ids) and vi.deleted_at is null
     order by pv.id`,
    { ids: itemIds }
  )
  return rows as ItemVariant[]
}

/** Whether a connected POS sets the store's counts, and when it last did. */
export async function loadCountSource(container: MedusaContainer, sellerId: string): Promise<InventoryCountSource> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await knex.raw(
    `select max(r.finished_at) as at
     from store_integration si
     join integration_sync_run r on r.seller_id = si.seller_id and r.provider_id = si.provider_id and r.deleted_at is null
     where si.seller_id = :seller and si.deleted_at is null and si.is_enabled
       and r.stream = :stream and r.status = :status`,
    { seller: sellerId, stream: IntegrationSyncStream.STOCK, status: IntegrationSyncRunStatus.SUCCESS }
  )
  const at = rows[0]?.at as Date | string | null | undefined
  return { synced: !!at, last_synced_at: at ? new Date(at).toISOString() : null }
}
