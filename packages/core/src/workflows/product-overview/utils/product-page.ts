import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { ProductOverviewSort, ProductOverviewView } from "@mercurjs/types"

import type { OverviewFilter } from "./product-overview"

const VIEW_WHERE: Partial<Record<ProductOverviewView, string>> = {
  all: "",
  live: "p.status = 'published'",
  not_live: "p.status <> 'published'",
}

const SORT_ORDER: Partial<Record<ProductOverviewSort, string>> = {
  best: "coalesce(s.sold, 0) desc, lower(p.title), p.id",
  name: "lower(p.title), p.id",
  updated: "p.updated_at desc, p.id",
}

/**
 * True when a page can be picked from the products alone. The other views and
 * sorts depend on readiness, stock or prices, worked out for every product.
 */
export const canPageDirectly = (f: OverviewFilter): boolean =>
  VIEW_WHERE[f.view ?? "all"] !== undefined && SORT_ORDER[f.sort ?? "best"] !== undefined

const SALES = `left join (
  select li.product_id, sum(oi.quantity) as sold
  from order_order_seller_seller os
  join "order" o on o.id = os.order_id and o.deleted_at is null and o.status not in ('canceled', 'draft') and o.created_at >= now() - interval '30 days'
  join order_item oi on oi.order_id = o.id and oi.version = o.version and oi.deleted_at is null
  join order_line_item li on li.id = oi.item_id
  where os.seller_id = :seller and os.deleted_at is null and li.product_id is not null
  group by li.product_id
) s on s.product_id = p.id`

const BRAND = `exists (select 1 from product_product_brand_brand pb join brand b on b.id = pb.brand_id and b.deleted_at is null
  where pb.product_id = p.id and pb.deleted_at is null`

const CATEGORY = `exists (select 1 from product_category_product cp join product_category c on c.id = cp.product_category_id and c.deleted_at is null
  where cp.product_id = p.id`

/** One page of product ids and how many match, without working out the whole catalogue. */
export async function pageProductIds(
  container: MedusaContainer,
  sellerId: string,
  f: OverviewFilter,
  page: { offset: number; limit: number }
): Promise<{ ids: string[]; count: number }> {
  const sort = f.sort ?? "best"
  const bindings: Record<string, unknown> = { seller: sellerId }
  const where = ["l.seller_id = :seller", "p.deleted_at is null"]
  const view = VIEW_WHERE[f.view ?? "all"]
  if (view) where.push(view)

  const q = (f.q ?? "").trim().toLowerCase()
  if (q) {
    bindings.q = q
    where.push(`(strpos(lower(p.title), :q) > 0
      or exists (select 1 from product_variant pv where pv.product_id = p.id and pv.deleted_at is null and strpos(lower(pv.sku), :q) > 0)
      or ${BRAND} and strpos(lower(b.name), :q) > 0))`)
  }
  if (f.brand_id === "none") {
    where.push(`not ${BRAND})`)
  } else if (f.brand_id) {
    bindings.brand = f.brand_id
    where.push(`${BRAND} and b.id = :brand)`)
  }
  if (f.category_id === "none") {
    where.push(`not ${CATEGORY})`)
  } else if (f.category_id) {
    bindings.category = f.category_id
    where.push(`${CATEGORY} and c.id = :category)`)
  }
  if (f.source) {
    where.push(`(p.metadata -> 'integration') is ${f.source === "synced" ? "not null" : "null"}`)
  }

  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const run = async (offset: number, limit: number) => {
    const { rows } = await knex.raw(
      `select p.id, count(*) over() as total
       from product p
       join product_product_seller_seller l on l.product_id = p.id and l.deleted_at is null
       ${sort === "best" ? SALES : ""}
       where ${where.join(" and ")}
       order by ${SORT_ORDER[sort]}
       limit :limit offset :offset`,
      { ...bindings, limit, offset }
    )
    return rows as { id: string; total: string | number }[]
  }

  const rows = await run(page.offset, page.limit)
  if (rows.length || page.offset === 0) {
    return { ids: rows.map((r) => r.id), count: Number(rows[0]?.total ?? 0) }
  }
  // Past the last page: still say how many there are.
  const [first] = await run(0, 1)
  return { ids: [], count: Number(first?.total ?? 0) }
}
