import type { SqlExecutor } from "./catalog-staging"

type Scope = { seller_id: string; provider_id: string }

export const MANUFACTURER_FIELD = "manufacturer"

export type SyncedAttribute = { name: string; value: string; value_id: string }

export type TaxonomyItem = {
  external_id: string
  product_id: string
  manufacturer: string | null
  attributes: Record<string, unknown> | null
  synced_attributes: SyncedAttribute[] | null
  synced_category_ids: string[] | null
}

/** The next eligible items that have a product. */
export async function listTaxonomyPage(
  db: SqlExecutor,
  scope: Scope,
  afterExternalId: string,
  limit: number
): Promise<TaxonomyItem[]> {
  return (await db.execute(
    `SELECT external_id, product_id, manufacturer, attributes, synced_attributes, synced_category_ids
      FROM integration_external_item
      WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL AND is_eligible
        AND product_id IS NOT NULL AND external_id > ?
      ORDER BY external_id
      LIMIT ?`,
    [scope.seller_id, scope.provider_id, afterExternalId, limit]
  )) as TaxonomyItem[]
}

/** Save what was last applied, to spot changes and vendor edits next run. */
export async function recordTaxonomy(
  db: SqlExecutor,
  scope: Scope,
  rows: {
    external_id: string
    synced_attributes: SyncedAttribute[]
    synced_category_ids: string[] | null
  }[]
): Promise<void> {
  if (!rows.length) {
    return
  }
  await db.execute(
    `UPDATE integration_external_item i SET
        synced_attributes = x.synced_attributes,
        synced_category_ids = x.synced_category_ids
      FROM jsonb_to_recordset(?::jsonb) AS x(
        external_id text, synced_attributes jsonb, synced_category_ids jsonb
      )
      WHERE i.seller_id = ? AND i.provider_id = ? AND i.deleted_at IS NULL
        AND i.external_id = x.external_id`,
    [JSON.stringify(rows), scope.seller_id, scope.provider_id]
  )
}

export type CategoryRuleValue = { value: string; count: number }

const MAX_VALUES = 500

/** The distinct values of one field among eligible items, most common first. */
export async function listCategoryRuleValues(
  db: SqlExecutor,
  scope: Scope,
  field: string
): Promise<CategoryRuleValue[]> {
  const expression =
    field === MANUFACTURER_FIELD ? "btrim(manufacturer)" : "btrim(attributes->>?)"
  const params = field === MANUFACTURER_FIELD ? [] : [field]
  const rows = (await db.execute(
    `SELECT ${expression} AS value, count(*) AS count
      FROM integration_external_item
      WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL AND is_eligible
      GROUP BY 1
      HAVING ${expression} IS NOT NULL AND ${expression} <> ''
      ORDER BY count(*) DESC, 1
      LIMIT ?`,
    [...params, scope.seller_id, scope.provider_id, ...params, ...params, MAX_VALUES]
  )) as { value: string; count: string | number }[]
  return rows.map((row) => ({ value: row.value, count: Number(row.count) }))
}
