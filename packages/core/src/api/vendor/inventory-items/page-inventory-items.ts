import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

type Filters = Record<string, unknown>
type Page = { skip?: number; take?: number; order?: Record<string, unknown> }

/** Columns matched exactly (one value or several). */
const EXACT_COLUMNS = ["id", "sku", "origin_country", "mid_code", "hs_code", "material"]
/** The same columns the inventory module's own search looks in. */
const SEARCH_COLUMNS = ["title", "sku", "description", "hs_code", "mid_code"]
const SORT_COLUMNS: Record<string, string> = {
  id: "i.id",
  title: "i.title",
  sku: "i.sku",
  created_at: "i.created_at",
  updated_at: "i.updated_at",
  stocked_quantity: "lv.stocked_quantity",
  reserved_quantity: "lv.reserved_quantity",
}
const QUANTITIES = ["stocked_quantity", "reserved_quantity"]

const toList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string" && v !== "")

const isTextFilter = (value: unknown) =>
  typeof value === "string" || (Array.isArray(value) && value.every((v) => typeof v === "string"))

const locationsOf = (filters: Filters): unknown =>
  (filters.location_levels as { location_id?: unknown } | undefined)?.location_id

const sortOf = (order: Page["order"]): { column: string; direction: "asc" | "desc" } | null => {
  const entries = Object.entries(order ?? {})
  if (!entries.length) return { column: "id", direction: "asc" }
  const [column, direction] = entries[0]
  if (entries.length > 1 || !SORT_COLUMNS[column] || typeof direction !== "string") return null
  return { column, direction: direction.toLowerCase() === "desc" ? "desc" : "asc" }
}

/**
 * True when a page of the store's inventory can be picked with one query.
 * Other filters (weight and sizes) go through the inventory module, which
 * needs the ids of everything the store has.
 */
export const canPageInventoryDirectly = (filters: Filters, order: Page["order"]): boolean => {
  if (!sortOf(order)) return false
  return Object.entries(filters).every(([key, value]) => {
    if (value === undefined) return true
    if (EXACT_COLUMNS.includes(key)) return isTextFilter(value)
    if (key === "q") return typeof value === "string"
    if (key === "requires_shipping") return typeof value === "boolean"
    if (key === "location_levels") {
      const locations = locationsOf(filters)
      const known = Object.keys((value ?? {}) as object).every((k) => k === "location_id")
      return known && (locations === undefined || isTextFilter(locations))
    }
    return false
  })
}

/** One page of the store's inventory item ids, in order, and how many match. */
export async function pageInventoryItemIds(
  container: MedusaContainer,
  sellerId: string,
  filters: Filters,
  page: Page
): Promise<{ ids: string[]; count: number }> {
  const sort = sortOf(page.order) ?? { column: "id", direction: "asc" }
  const skip = page.skip ?? 0
  const bindings: Record<string, unknown> = { seller: sellerId }
  const where = ["l.seller_id = :seller", "i.deleted_at is null"]

  for (const column of EXACT_COLUMNS) {
    if (filters[column] === undefined) continue
    bindings[column] = toList(filters[column])
    where.push(`i.${column} = any(:${column})`)
  }
  if (filters.q) {
    bindings.q = `%${filters.q}%`
    where.push(`(${SEARCH_COLUMNS.map((c) => `i.${c} ilike :q`).join(" or ")})`)
  }
  if (typeof filters.requires_shipping === "boolean") {
    bindings.requires_shipping = filters.requires_shipping
    where.push("i.requires_shipping = :requires_shipping")
  }
  const locations = toList(locationsOf(filters))
  if (locations.length) {
    bindings.locations = locations
    where.push(`exists (select 1 from inventory_level il
      where il.inventory_item_id = i.id and il.deleted_at is null and il.location_id = any(:locations))`)
  }

  const levels = QUANTITIES.includes(sort.column)
    ? `left join (
        select inventory_item_id, sum(stocked_quantity) as stocked_quantity, sum(reserved_quantity) as reserved_quantity
        from inventory_level where deleted_at is null group by inventory_item_id
      ) lv on lv.inventory_item_id = i.id`
    : ""
  const orderBy =
    sort.column === "id" ? `i.id ${sort.direction}` : `${SORT_COLUMNS[sort.column]} ${sort.direction}, i.id`

  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const run = async (limit: number, offset: number) => {
    const { rows } = await knex.raw(
      `select i.id, count(*) over() as total
       from inventory_item i
       join inventory_inventory_item_seller_seller l on l.inventory_item_id = i.id and l.deleted_at is null
       ${levels}
       where ${where.join(" and ")}
       order by ${orderBy}
       limit :limit offset :offset`,
      { ...bindings, limit, offset }
    )
    return rows as { id: string; total: string | number }[]
  }

  const rows = await run(page.take ?? 20, skip)
  if (rows.length || !skip) {
    return { ids: rows.map((r) => r.id), count: Number(rows[0]?.total ?? 0) }
  }
  // Past the last page: still say how many there are.
  const [first] = await run(1, 0)
  return { ids: [], count: Number(first?.total ?? 0) }
}
