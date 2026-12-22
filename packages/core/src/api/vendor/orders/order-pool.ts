import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { StoreOrderStatusType } from "@mercurjs/types"

/**
 * The store's orders, filtered and paged in the database instead of loading
 * every order id into memory. Mirrors `resolveEffectiveStoreStatus` and the
 * branch matching the list route used to do in code.
 */

/** Effective store status of `o` (the order) as SQL; same rules as resolveEffectiveStoreStatus. */
const EFFECTIVE_STATUS = `case
  when o.status = 'canceled' then '${StoreOrderStatusType.CANCELLED}'
  when ext.current_status is not null then cast(ext.current_status as text)
  when o.status = 'completed' then '${StoreOrderStatusType.DELIVERED}'
  else '${StoreOrderStatusType.ORDER_PLACED}'
end`

/** Latest store-status row of the order (one per order). */
const EXTENSION_JOIN = `left join lateral (
  select e.current_status from order_extension e
  where e.order_id = o.id and e.deleted_at is null
  order by e.updated_at desc limit 1
) ext on true`

/** An order belongs to a branch when it was fulfilled, booked, moved or shipped from there. */
const BRANCH_MATCH = `(
  exists (select 1 from order_extension bx
    where bx.order_id = o.id and bx.deleted_at is null and bx.fulfilment_location_id = any(:locations))
  or exists (select 1 from slot_booking sb
    where sb.order_id = o.id and sb.deleted_at is null and sb.stock_location_id = any(:locations))
  or exists (select 1 from order_fulfillment ofl
    join fulfillment f on f.id = ofl.fulfillment_id and f.deleted_at is null
    where ofl.order_id = o.id and ofl.deleted_at is null and f.location_id = any(:locations))
  or exists (select 1 from order_shipping os
    join order_shipping_method sm on sm.id = os.shipping_method_id and sm.deleted_at is null
    join shipping_option so on so.id = sm.shipping_option_id and so.deleted_at is null
    join service_zone sz on sz.id = so.service_zone_id and sz.deleted_at is null
    join location_fulfillment_set lfs on lfs.fulfillment_set_id = sz.fulfillment_set_id and lfs.deleted_at is null
    where os.order_id = o.id and os.deleted_at is null and lfs.stock_location_id = any(:locations))
)`

const IN_PROGRESS = [
  StoreOrderStatusType.CONFIRMED,
  StoreOrderStatusType.PREPARING,
  StoreOrderStatusType.READY_FOR_PICKUP,
  StoreOrderStatusType.OUT_FOR_DELIVERY,
]

export type OrderPoolFilters = {
  sellerId: string
  /** Limit to these order ids (branch-limited members). */
  readableIds?: string[] | null
  /** Orders handled by any of these branches. */
  locationIds?: string[]
  /** Effective store statuses to keep. */
  statuses?: string[]
  /** pending | in_progress | completed | canceled */
  statusGroup?: string | null
}

type Bindings = Record<string, unknown>

const buildPool = (filters: OrderPoolFilters, bindings: Bindings) => {
  const where: string[] = [
    "o.deleted_at is null",
    "o.is_draft_order = false",
  ]
  bindings.seller = filters.sellerId
  if (filters.readableIds) {
    bindings.readable = filters.readableIds
    where.push("o.id = any(:readable)")
  }
  if (filters.locationIds?.length) {
    bindings.locations = filters.locationIds
    where.push(BRANCH_MATCH)
  }
  const inner = `select o.id, o.created_at, o.status as order_status, ${EFFECTIVE_STATUS} as eff
    from "order" o
    join order_order_seller_seller l on l.order_id = o.id and l.deleted_at is null and l.seller_id = :seller
    ${EXTENSION_JOIN}
    where ${where.join(" and ")}`

  const outer: string[] = []
  if (filters.statuses?.length) {
    bindings.statuses = filters.statuses
    outer.push("t.eff = any(:statuses)")
  }
  switch (filters.statusGroup) {
    case "pending":
      outer.push(`t.eff = '${StoreOrderStatusType.ORDER_PLACED}'`)
      break
    case "in_progress":
      bindings.inProgress = IN_PROGRESS
      outer.push("t.eff = any(:inProgress)")
      break
    case "completed":
      outer.push(`(t.eff = '${StoreOrderStatusType.DELIVERED}' or t.order_status = 'completed')`)
      break
    case "canceled":
      outer.push(`t.eff = '${StoreOrderStatusType.CANCELLED}'`)
      break
  }
  return { inner, outer: outer.length ? `where ${outer.join(" and ")}` : "" }
}

/** One page of the store's order ids, newest (or oldest) first, plus the total count. */
export async function pageOrderIds(
  container: MedusaContainer,
  filters: OrderPoolFilters,
  page: { skip: number; take: number; direction: "asc" | "desc" }
): Promise<{ ids: string[]; count: number }> {
  if (filters.readableIds && !filters.readableIds.length) {
    return { ids: [], count: 0 }
  }
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const bindings: Bindings = { skip: page.skip, take: page.take }
  const { inner, outer } = buildPool(filters, bindings)
  const direction = page.direction === "asc" ? "asc" : "desc"
  const { rows } = await knex.raw(
    `select t.id, count(*) over() as total_count
     from (${inner}) t
     ${outer}
     order by t.created_at ${direction}, t.id ${direction}
     limit :take offset :skip`,
    bindings
  )
  const list = rows as { id: string; total_count: string | number }[]
  if (list.length) {
    return { ids: list.map((r) => r.id), count: Number(list[0].total_count) }
  }
  if (page.skip === 0) {
    return { ids: [], count: 0 }
  }
  // Past the last page: still answer the real count.
  const { rows: countRows } = await knex.raw(
    `select count(*) as n from (${inner}) t ${outer}`,
    bindings
  )
  return { ids: [], count: Number((countRows as { n: string | number }[])[0]?.n ?? 0) }
}

/** Every order id of the store (for filters the database path doesn't cover). */
export async function listStoreOrderIds(
  container: MedusaContainer,
  sellerId: string
): Promise<string[]> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await knex.raw(
    `select l.order_id from order_order_seller_seller l
     where l.seller_id = :seller and l.deleted_at is null`,
    { seller: sellerId }
  )
  return (rows as { order_id: string }[]).map((r) => r.order_id)
}

/**
 * Orders per effective status: everything still open, plus delivered and
 * cancelled ones created since `since`. Also the oldest order still waiting
 * on its first status.
 */
export async function countOrdersByStatus(
  container: MedusaContainer,
  sellerId: string,
  since: Date,
  readableIds: string[] | null
): Promise<{ counts: Record<string, number>; oldestPlacedAt: Date | null }> {
  if (readableIds && !readableIds.length) {
    return { counts: {}, oldestPlacedAt: null }
  }
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const bindings: Bindings = { since }
  const { inner } = buildPool({ sellerId, readableIds }, bindings)
  const { rows } = await knex.raw(
    `select t.eff, count(*) as n, min(t.created_at) as oldest
     from (${inner}) t
     where not (t.eff in ('${StoreOrderStatusType.DELIVERED}', '${StoreOrderStatusType.CANCELLED}') and t.created_at < :since)
     group by t.eff`,
    bindings
  )
  const counts: Record<string, number> = {}
  let oldestPlacedAt: Date | null = null
  for (const row of rows as { eff: string; n: string | number; oldest: Date | string }[]) {
    counts[row.eff] = Number(row.n)
    if (row.eff === StoreOrderStatusType.ORDER_PLACED && row.oldest) {
      oldestPlacedAt = new Date(row.oldest)
    }
  }
  return { counts, oldestPlacedAt }
}
