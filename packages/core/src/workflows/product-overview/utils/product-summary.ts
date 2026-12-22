import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { ProductRecommendedCheck, ProductRequiredCheck } from "@mercurjs/types"

import { sellerCurrency } from "../../store-pricing"

/** A description shorter than this doesn't count as one. */
export const MIN_DESCRIPTION_LENGTH = 40
export const LOW_STOCK = 3

/**
 * What the Products workspace needs about every product to count, filter and
 * sort a whole catalogue (tens of thousands of products) in one go. Exact
 * prices and stock per branch are loaded only for the page shown.
 */
export type ProductSummary = {
  id: string
  title: string
  status: string
  is_live: boolean
  thumbnail: string | null
  image_count: number
  description_length: number
  brand: { id: string; name: string } | null
  categories: { id: string; name: string }[]
  skus: string[]
  variant_count: number
  is_synced: boolean
  mrp: number | null
  discounted: boolean
  available_total: number
  any_low: boolean
  sold_30d: number
  sold_prev_30d: number
  revenue_30d: number
  missing_attribute_ids: string[]
  missing_required: ProductRequiredCheck[]
  missing_recommended: ProductRecommendedCheck[]
  can_go_live: boolean
  updated_at: string | null
}

type Knex = {
  raw: (sql: string, bindings: Record<string, unknown>) => Promise<{ rows: Record<string, unknown>[] }>
}

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v) || 0)

const SUMMARY_SQL = (withIds: boolean, withBranches: boolean) => `
with sp as (
  select p.id from product p
  join product_product_seller_seller l on l.product_id = p.id and l.deleted_at is null
  where l.seller_id = :seller and p.deleted_at is null ${withIds ? "and p.id = any(:ids)" : ""}
),
v as (
  select pv.id, pv.product_id, pv.sku from product_variant pv join sp on sp.id = pv.product_id where pv.deleted_at is null
),
vagg as (
  select product_id, count(*) as variant_count, array_remove(array_agg(sku order by sku), null) as skus from v group by product_id
),
base as (
  select v.id as variant_id, v.product_id, min(pr.amount) as mrp
  from v
  left join product_variant_price_set vps on vps.variant_id = v.id and vps.deleted_at is null
  left join price pr on pr.price_set_id = vps.price_set_id and pr.deleted_at is null and pr.price_list_id is null
    and coalesce(pr.rules_count, 0) = 0 and pr.min_quantity is null and lower(pr.currency_code) = :currency
  group by v.id, v.product_id
),
bagg as (
  select product_id, count(*) filter (where mrp is null) as no_mrp, min(mrp) as mrp from base group by product_id
),
disc as (
  select distinct b.product_id from base b
  join product_variant_price_set vps on vps.variant_id = b.variant_id and vps.deleted_at is null
  join price pr on pr.price_set_id = vps.price_set_id and pr.deleted_at is null and pr.price_list_id is not null and lower(pr.currency_code) = :currency
  join price_list pl on pl.id = pr.price_list_id and pl.deleted_at is null and pl.status = 'active'
    and (pl.starts_at is null or pl.starts_at <= now()) and (pl.ends_at is null or pl.ends_at > now())
  where b.mrp is not null and pr.amount < b.mrp
),
locs as (
  select stock_location_id from stock_location_stock_location_seller_seller where seller_id = :seller and deleted_at is null
    ${withBranches ? "and stock_location_id = any(:branches)" : ""}
),
stock as (
  select v.product_id, il.location_id, sum(il.stocked_quantity) as st, sum(il.reserved_quantity) as rs
  from v
  join product_variant_inventory_item vi on vi.variant_id = v.id and vi.deleted_at is null
  join inventory_level il on il.inventory_item_id = vi.inventory_item_id and il.deleted_at is null
  where il.location_id in (select stock_location_id from locs)
  group by v.product_id, il.location_id
),
sagg as (
  select product_id, sum(greatest(st - rs, 0)) as avail, bool_or(st - rs > 0 and st - rs <= ${LOW_STOCK}) as low from stock group by product_id
),
cats as (
  select cp.product_id, json_agg(json_build_object('id', c.id, 'name', c.name) order by c.name) as cats
  from product_category_product cp
  join sp on sp.id = cp.product_id
  join product_category c on c.id = cp.product_category_id and c.deleted_at is null
  group by cp.product_id
),
imgs as (
  select i.product_id, count(*) as n from image i join sp on sp.id = i.product_id where i.deleted_at is null group by i.product_id
),
req as (
  select distinct cp.product_id, a.id as attribute_id
  from product_category_product cp
  join sp on sp.id = cp.product_id
  join product_product_category_attribute_attribute ca on ca.product_category_id = cp.product_category_id and ca.deleted_at is null
  join attribute a on a.id = ca.attribute_id and a.deleted_at is null and a.is_required = true
),
filled as (
  select distinct pa.product_id, av.attribute_id
  from product_product_attribute_attribute_value pa
  join sp on sp.id = pa.product_id
  join attribute_value av on av.id = pa.attribute_value_id and av.deleted_at is null and trim(coalesce(av.value, '')) <> ''
  where pa.deleted_at is null
),
miss as (
  select r.product_id, array_agg(r.attribute_id) as ids
  from req r left join filled f on f.product_id = r.product_id and f.attribute_id = r.attribute_id
  where f.attribute_id is null
  group by r.product_id
),
sales as (
  select li.product_id,
    sum(case when o.created_at >= now() - interval '30 days' then oi.quantity else 0 end) as sold,
    sum(case when o.created_at < now() - interval '30 days' then oi.quantity else 0 end) as prev,
    sum(case when o.created_at >= now() - interval '30 days' then oi.quantity * coalesce(oi.unit_price, li.unit_price) else 0 end) as revenue
  from order_order_seller_seller os
  join "order" o on o.id = os.order_id and o.deleted_at is null and o.status not in ('canceled', 'draft') and o.created_at >= now() - interval '60 days'
  join order_item oi on oi.order_id = o.id and oi.version = o.version and oi.deleted_at is null
  join order_line_item li on li.id = oi.item_id
  where os.seller_id = :seller and os.deleted_at is null and li.product_id is not null
  group by li.product_id
)
select p.id, p.title, p.status, p.thumbnail, p.updated_at,
  length(trim(coalesce(p.description, ''))) as desc_len,
  (p.metadata -> 'integration') is not null as synced,
  coalesce(im.n, 0) as image_count,
  br.id as brand_id, br.name as brand_name,
  coalesce(c.cats, '[]') as cats,
  coalesce(va.skus, '{}') as skus,
  coalesce(va.variant_count, 0) as variant_count,
  coalesce(ba.no_mrp, 0) as no_mrp,
  ba.mrp as mrp,
  (d.product_id is not null) as discounted,
  coalesce(s.avail, 0) as avail,
  coalesce(s.low, false) as low,
  coalesce(m.ids, '{}') as missing_attrs,
  coalesce(sa.sold, 0) as sold, coalesce(sa.prev, 0) as prev, coalesce(sa.revenue, 0) as revenue
from sp
join product p on p.id = sp.id
left join lateral (
  select b.id, b.name from product_product_brand_brand pb join brand b on b.id = pb.brand_id and b.deleted_at is null
  where pb.product_id = p.id and pb.deleted_at is null limit 1
) br on true
left join cats c on c.product_id = p.id
left join vagg va on va.product_id = p.id
left join bagg ba on ba.product_id = p.id
left join disc d on d.product_id = p.id
left join sagg s on s.product_id = p.id
left join imgs im on im.product_id = p.id
left join miss m on m.product_id = p.id
left join sales sa on sa.product_id = p.id
`

export async function loadProductSummaries(
  container: MedusaContainer,
  sellerId: string,
  productIds?: string[],
  /** Count stock at these branches only (a member limited to them); null = all. */
  branchIds: string[] | null = null
): Promise<ProductSummary[]> {
  if (productIds && !productIds.length) return []
  const knex = container.resolve<Knex>(ContainerRegistrationKeys.PG_CONNECTION)
  const currency = await sellerCurrency(container, sellerId)
  const { rows } = await knex.raw(SUMMARY_SQL(!!productIds, !!branchIds), {
    seller: sellerId,
    currency: currency.toLowerCase(),
    ...(productIds ? { ids: productIds } : {}),
    ...(branchIds ? { branches: branchIds } : {}),
  })
  return rows.map((r): ProductSummary => {
    const imageCount = num(r.image_count) || (r.thumbnail ? 1 : 0)
    const categories = (Array.isArray(r.cats) ? r.cats : []) as { id: string; name: string | null }[]
    const variantCount = num(r.variant_count)
    const missingAttrs = (Array.isArray(r.missing_attrs) ? r.missing_attrs : []) as string[]
    const available = num(r.avail)
    const descLen = num(r.desc_len)
    const missingRequired: ProductRequiredCheck[] = []
    if (!imageCount) missingRequired.push("photo")
    if (!categories.length) missingRequired.push("category")
    if (!variantCount || num(r.no_mrp) > 0 || r.mrp === null) missingRequired.push("price")
    if (missingAttrs.length) missingRequired.push("attributes")
    const missingRecommended: ProductRecommendedCheck[] = []
    if (available === 0) missingRecommended.push("stock")
    if (descLen < MIN_DESCRIPTION_LENGTH) missingRecommended.push("description")
    if (!r.brand_id) missingRecommended.push("brand")
    return {
      id: String(r.id),
      title: (r.title as string | null) ?? "",
      status: String(r.status),
      is_live: r.status === "published",
      thumbnail: (r.thumbnail as string | null) ?? null,
      image_count: imageCount,
      description_length: descLen,
      brand: r.brand_id ? { id: String(r.brand_id), name: (r.brand_name as string | null) ?? "" } : null,
      categories: categories.map((c) => ({ id: c.id, name: c.name ?? "" })),
      skus: (Array.isArray(r.skus) ? r.skus : []) as string[],
      variant_count: variantCount,
      is_synced: r.synced === true,
      mrp: r.mrp === null || r.mrp === undefined ? null : num(r.mrp),
      discounted: r.discounted === true,
      available_total: available,
      any_low: r.low === true,
      sold_30d: num(r.sold),
      sold_prev_30d: num(r.prev),
      revenue_30d: Math.round(num(r.revenue) * 100) / 100,
      missing_attribute_ids: missingAttrs,
      missing_required: missingRequired,
      missing_recommended: missingRecommended,
      can_go_live: missingRequired.length === 0,
      updated_at: r.updated_at ? new Date(r.updated_at as string).toISOString() : null,
    }
  })
}

/** For each attribute, the store's products in its categories and how many have a value. */
export async function attributeUsage(
  container: MedusaContainer,
  sellerId: string,
  attributeIds: string[]
): Promise<Map<string, { in_categories: number; used_by: number }>> {
  const out = new Map<string, { in_categories: number; used_by: number }>()
  if (!attributeIds.length) return out
  const knex = container.resolve<Knex>(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await knex.raw(
    `select ca.attribute_id, count(distinct cp.product_id) as in_cats, count(distinct f.product_id) as used
     from product_product_category_attribute_attribute ca
     join product_category_product cp on cp.product_category_id = ca.product_category_id
     join product_product_seller_seller ps on ps.product_id = cp.product_id and ps.seller_id = :seller and ps.deleted_at is null
     join product p on p.id = cp.product_id and p.deleted_at is null
     left join (
       select pa.product_id, av.attribute_id from product_product_attribute_attribute_value pa
       join attribute_value av on av.id = pa.attribute_value_id and av.deleted_at is null and trim(coalesce(av.value, '')) <> ''
       where pa.deleted_at is null
     ) f on f.product_id = cp.product_id and f.attribute_id = ca.attribute_id
     where ca.deleted_at is null and ca.attribute_id = any(:ids)
     group by ca.attribute_id`,
    { seller: sellerId, ids: attributeIds }
  )
  for (const r of rows) out.set(String(r.attribute_id), { in_categories: num(r.in_cats), used_by: num(r.used) })
  return out
}
