import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * A store's published products, filtered and paged in the database instead of
 * loading every linked product id into memory and sending them all back as one
 * `id IN (…)` list. A store can have many times more drafts than published
 * products (POS syncs create drafts), so that list was mostly waste.
 */

export type StoreProductPoolFilters = {
  sellerId: string
  /** Limit to these products (e.g. the ones matching a store handle). */
  productIds?: string[]
  brandIds?: string[]
  /** One entry per attribute: OR within its values, AND across entries. */
  attributes?: { attributeId: string; values: string[] }[]
  categoryIds?: string[]
  tagIds?: string[]
  collectionIds?: string[]
  typeIds?: string[]
}

type Bindings = Record<string, string | number | string[]>

const buildPool = (filters: StoreProductPoolFilters) => {
  const bindings: Bindings = { seller: filters.sellerId }
  const where = [
    "p.deleted_at is null",
    "p.status = 'published'",
    `exists (select 1 from product_product_seller_seller l
      where l.product_id = p.id and l.seller_id = :seller and l.deleted_at is null)`,
  ]
  const add = (name: string, values: string[] | undefined, condition: string) => {
    if (values) {
      bindings[name] = values
      where.push(condition)
    }
  }

  add("productIds", filters.productIds, "p.id = any(:productIds)")
  add("collectionIds", filters.collectionIds, "p.collection_id = any(:collectionIds)")
  add("typeIds", filters.typeIds, "p.type_id = any(:typeIds)")
  add(
    "categoryIds",
    filters.categoryIds,
    `exists (select 1 from product_category_product pc
      where pc.product_id = p.id and pc.product_category_id = any(:categoryIds))`
  )
  add(
    "tagIds",
    filters.tagIds,
    `exists (select 1 from product_tags pt
      where pt.product_id = p.id and pt.product_tag_id = any(:tagIds))`
  )
  add(
    "brandIds",
    filters.brandIds,
    `exists (select 1 from product_product_brand_brand pb
      where pb.product_id = p.id and pb.brand_id = any(:brandIds) and pb.deleted_at is null)`
  )
  filters.attributes?.forEach((group, i) => {
    bindings[`attribute${i}`] = group.attributeId
    add(
      `attributeValues${i}`,
      group.values,
      `exists (select 1 from product_product_attribute_attribute_value pa
        join attribute_value av on av.id = pa.attribute_value_id and av.deleted_at is null
        where pa.product_id = p.id and pa.deleted_at is null
          and av.attribute_id = :attribute${i} and av.value = any(:attributeValues${i}))`
    )
  })

  return { from: `from product p where ${where.join(" and ")}`, bindings }
}

/** One page of the store's published product ids (by id), plus how many match in total. */
export async function pageStoreProductIds(
  container: MedusaContainer,
  filters: StoreProductPoolFilters,
  page: { skip: number; take: number }
): Promise<{ ids: string[]; count: number }> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { from, bindings } = buildPool(filters)
  const { rows } = await knex.raw(
    `select p.id, count(*) over() as total_count ${from}
     order by p.id limit :take offset :skip`,
    { ...bindings, ...page }
  )
  const list = rows as { id: string; total_count: string | number }[]
  if (list.length) {
    return { ids: list.map((r) => r.id), count: Number(list[0].total_count) }
  }
  if (page.skip === 0) {
    return { ids: [], count: 0 }
  }
  // Past the last page: still answer the real count.
  const { rows: counted } = await knex.raw(`select count(*) as n ${from}`, bindings)
  return { ids: [], count: Number((counted as { n: string | number }[])[0]?.n ?? 0) }
}

/** Every published product id of the store matching the filters, by id (or newest first). */
export async function listStoreProductIds(
  container: MedusaContainer,
  filters: StoreProductPoolFilters,
  options: { newestFirst?: boolean; take?: number } = {}
): Promise<string[]> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { from, bindings } = buildPool(filters)
  const { rows } = await knex.raw(
    `select p.id ${from}
     order by ${options.newestFirst ? "p.created_at desc, p.id" : "p.id"}
     ${options.take === undefined ? "" : "limit :take"}`,
    { ...bindings, ...(options.take === undefined ? {} : { take: options.take }) }
  )
  return (rows as { id: string }[]).map((r) => r.id)
}
