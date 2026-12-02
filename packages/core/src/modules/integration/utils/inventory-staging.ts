import type { SqlExecutor } from "./catalog-staging"

type Scope = { seller_id: string; provider_id: string }

export type StockChange = {
  id: string
  item_external_id: string
  variant_id: string
  /** The branch that should hold this stock; null when it can't be sold from this outlet. */
  target_location_id: string | null
  /** floor(Σ in-stock lots) − buffer, never below zero. Zero when there's no target. */
  available: number
  synced_stock: number | null
  synced_stock_location_id: string | null
}

/**
 * Every item × outlet row with a variant, with the branch it should stock and
 * how much (D-046): floor(Σ in-stock lots) − max(row buffer, store default),
 * never below zero, and zero when it can't be sold from that outlet. Only
 * eligible items at mapped, active, online outlets have a target branch.
 * Bindings: default buffer, seller id, provider id, then any in `extraWhere`.
 * The inventory sync and the nightly reconciliation share this so they agree.
 */
const stockRowsSql = (extraWhere = "") => `
  SELECT l.id, l.item_external_id, i.variant_id, l.synced_stock, l.synced_stock_location_id,
    t.target_location_id,
    CASE WHEN t.target_location_id IS NULL THEN 0 ELSE greatest(
      0,
      floor(coalesce((
        SELECT sum(s.quantity) FROM integration_external_stock s
        WHERE s.seller_id = l.seller_id AND s.provider_id = l.provider_id
          AND s.item_external_id = l.item_external_id
          AND s.location_external_id = l.location_external_id
          AND s.deleted_at IS NULL AND s.quantity > 0
      ), 0)) - greatest(coalesce(l.buffer_qty, 0), ?)
    ) END AS available
  FROM integration_external_item_location l
  JOIN integration_external_item i
    ON i.seller_id = l.seller_id AND i.provider_id = l.provider_id
    AND i.external_id = l.item_external_id
    AND i.deleted_at IS NULL AND i.variant_id IS NOT NULL
  LEFT JOIN integration_location o
    ON o.seller_id = l.seller_id AND o.provider_id = l.provider_id
    AND o.external_id = l.location_external_id AND o.deleted_at IS NULL
  CROSS JOIN LATERAL (
    SELECT CASE WHEN i.is_eligible AND l.is_online AND o.status = 'active'
      THEN o.stock_location_id END AS target_location_id
  ) t
  WHERE l.seller_id = ? AND l.provider_id = ? AND l.deleted_at IS NULL
    AND (t.target_location_id IS NOT NULL OR l.synced_stock_location_id IS NOT NULL)
    ${extraWhere}`

/**
 * The next item × outlet rows whose stock differs from what was last written to
 * Medusa (D-046). Only eligible items with a variant, at mapped, active, online
 * outlets, have stock to sell. A row that held stock elsewhere stays in the list
 * until that branch is zeroed. Ordered by id, so a run passes a failing row once.
 */
export async function listStockChangesPage(
  db: SqlExecutor,
  scope: Scope,
  defaultBuffer: number,
  afterId: string,
  limit: number
): Promise<StockChange[]> {
  const rows = (await db.execute(
    `SELECT * FROM (${stockRowsSql("AND l.id > ?")}) c
      WHERE (c.synced_stock_location_id IS NULL AND c.target_location_id IS NOT NULL AND c.available > 0)
        OR (c.synced_stock_location_id IS NOT NULL AND (
          c.target_location_id IS DISTINCT FROM c.synced_stock_location_id
          OR c.available IS DISTINCT FROM c.synced_stock
        ))
      ORDER BY c.id
      LIMIT ?`,
    [defaultBuffer, scope.seller_id, scope.provider_id, afterId, limit]
  )) as (Omit<StockChange, "available"> & { available: string | number })[]

  return rows.map((row) => ({ ...row, available: Number(row.available) }))
}

/** Save what Medusa now holds for each row. */
export async function recordAppliedStock(
  db: SqlExecutor,
  scope: Scope,
  rows: { id: string; synced_stock: number | null; synced_stock_location_id: string | null }[]
): Promise<void> {
  if (!rows.length) {
    return
  }
  await db.execute(
    `UPDATE integration_external_item_location l SET
        synced_stock = x.synced_stock,
        synced_stock_location_id = x.synced_stock_location_id
      FROM jsonb_to_recordset(?::jsonb) AS x(
        id text, synced_stock integer, synced_stock_location_id text
      )
      WHERE l.seller_id = ? AND l.provider_id = ? AND l.id = x.id`,
    [JSON.stringify(rows), scope.seller_id, scope.provider_id]
  )
}

export type ReconcileItem = {
  external_id: string
  name: string | null
  sku: string | null
  variant_id: string
  /** Each outlet row of the item: where its stock belongs, how much, and what was last written. */
  rows: {
    id: string
    target_location_id: string | null
    available: number
    synced_stock: number | null
    synced_stock_location_id: string | null
  }[]
}

/**
 * The next items (by external id) that have a variant, with their outlet rows,
 * for the nightly reconciliation. Items with no row to stock are included too,
 * so stock added by hand for them is found and zeroed.
 */
export async function listReconcileItemsPage(
  db: SqlExecutor,
  scope: Scope,
  defaultBuffer: number,
  afterExternalId: string,
  limit: number
): Promise<ReconcileItem[]> {
  const items = (await db.execute(
    `SELECT external_id, name, sku, variant_id FROM integration_external_item
      WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL
        AND variant_id IS NOT NULL AND external_id > ?
      ORDER BY external_id
      LIMIT ?`,
    [scope.seller_id, scope.provider_id, afterExternalId, limit]
  )) as Omit<ReconcileItem, "rows">[]
  if (!items.length) {
    return []
  }

  const rows = (await db.execute(
    `SELECT * FROM (${stockRowsSql("AND l.item_external_id IN (SELECT jsonb_array_elements_text(?::jsonb))")}) c ORDER BY c.id`,
    [defaultBuffer, scope.seller_id, scope.provider_id, JSON.stringify(items.map((i) => i.external_id))]
  )) as {
    id: string
    item_external_id: string
    target_location_id: string | null
    available: string | number
    synced_stock: number | null
    synced_stock_location_id: string | null
  }[]

  const byItem = new Map<string, ReconcileItem["rows"]>()
  for (const row of rows) {
    const list = byItem.get(row.item_external_id) ?? []
    list.push({
      id: row.id,
      target_location_id: row.target_location_id,
      available: Number(row.available),
      synced_stock: row.synced_stock === null ? null : Number(row.synced_stock),
      synced_stock_location_id: row.synced_stock_location_id,
    })
    byItem.set(row.item_external_id, list)
  }
  return items.map((item) => ({ ...item, rows: byItem.get(item.external_id) ?? [] }))
}

/**
 * Branches this integration manages: mapped to an outlet, or still holding
 * stock the sync wrote. Other locations of the store are never touched.
 */
export async function listManagedLocationIds(db: SqlExecutor, scope: Scope): Promise<string[]> {
  const rows = (await db.execute(
    `SELECT stock_location_id AS id FROM integration_location
        WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL AND stock_location_id IS NOT NULL
      UNION
      SELECT synced_stock_location_id FROM integration_external_item_location
        WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL AND synced_stock_location_id IS NOT NULL`,
    [scope.seller_id, scope.provider_id, scope.seller_id, scope.provider_id]
  )) as { id: string }[]
  return rows.map((row) => row.id)
}
