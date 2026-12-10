import { generateEntityId } from "@medusajs/framework/utils"
import { ExternalSale, ExternalSaleKind } from "@mercurjs/types"

import { hashOf, SqlExecutor } from "./catalog-staging"
import { normalizeMobile, PhoneStatus } from "./phone"

/**
 * Bulk staging writes for POS bills (D-051). One page is written with a few
 * set-based statements: rows travel as one jsonb parameter, expanded with
 * jsonb_to_recordset (no bind-parameter limit, no knex array expansion).
 *
 * A bill whose stored data is unchanged only gets `last_seen_at` bumped; a
 * new or changed bill is upserted and its lines replaced as a set. What is
 * stored is decided here, not by providers: the phone only as E.164 and the
 * name only when that phone is valid.
 */

type Scope = { seller_id: string; provider_id: string }

type CountRow = Record<string, string | number | null>

const rowsOf = (result: unknown): CountRow[] =>
  Array.isArray(result) ? (result as CountRow[]) : []

const text = (value: unknown, max = 500): string | null => {
  if (value === null || value === undefined) {
    return null
  }
  const s = String(value).trim()
  return s ? s.slice(0, max) : null
}

const finite = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") {
    return null
  }
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const RAW_NUMBER = (column: string) =>
  `CASE WHEN x.${column} IS NULL THEN NULL ELSE jsonb_build_object('value', x.${column}::text, 'precision', 20) END`

const KINDS = new Set<string>(Object.values(ExternalSaleKind))

const DATE = /^\d{4}-\d{2}-\d{2}$/

export type SalesPageResult = {
  /** Bills on the page (after dropping unusable rows and duplicates). */
  bills: number
  created: number
  updated: number
  unchanged: number
  /** Lines written for new or changed bills. */
  lines: number
  /** Bills without a key, location or valid date. */
  skipped: number
  valid_phone: number
  invalid_phone: number
  blank_phone: number
}

type SaleLineRow = {
  line_no: number
  item_external_id: string
  item_name: string | null
  quantity: number
  unit_price: number | null
  mrp: number | null
  amount: number | null
  attributes: Record<string, unknown> | null
}

type SaleRow = {
  external_id: string
  location_external_id: string
  document_number: string | null
  kind: string
  bill_date: string
  billed_at: string | null
  customer_code: string | null
  customer_name: string | null
  phone_e164: string | null
  phone_status: PhoneStatus
  total_amount: number | null
  discount_amount: number | null
  line_count: number
  attributes: Record<string, unknown> | null
  external_cursor: string | null
  raw_hash: string
  lines: SaleLineRow[]
}

const isoOrNull = (value: unknown): string | null => {
  const s = text(value)
  if (!s) {
    return null
  }
  const time = new Date(s)
  return Number.isNaN(time.getTime()) ? null : time.toISOString()
}

/** What gets stored for one provider bill, or null when it can't be keyed. */
export function toSaleRow(sale: ExternalSale): SaleRow | null {
  const externalId = text(sale.external_id)
  const location = text(sale.location_external_id)
  const billDate = text(sale.bill_date)
  if (!externalId || !location || !billDate || !DATE.test(billDate)) {
    return null
  }

  const phone = normalizeMobile(sale.customer_phone)
  const lines: SaleLineRow[] = []
  const seenLines = new Set<number>()
  for (const line of sale.lines ?? []) {
    const item = text(line.item_external_id)
    const quantity = finite(line.quantity)
    const lineNo = finite(line.line_no)
    if (!item || quantity === null || lineNo === null || seenLines.has(lineNo)) {
      continue
    }
    seenLines.add(lineNo)
    lines.push({
      line_no: lineNo,
      item_external_id: item,
      item_name: text(line.item_name),
      quantity,
      unit_price: finite(line.unit_price),
      mrp: finite(line.mrp),
      amount: finite(line.amount),
      attributes: line.attributes ?? null,
    })
  }
  lines.sort((a, b) => a.line_no - b.line_no)

  const data = {
    location_external_id: location,
    document_number: text(sale.document_number),
    kind: KINDS.has(String(sale.kind)) ? String(sale.kind) : ExternalSaleKind.SALE,
    bill_date: billDate,
    billed_at: isoOrNull(sale.billed_at),
    customer_code: text(sale.customer_code, 100),
    // A name without a reachable phone serves no feature; don't keep it.
    customer_name: phone.status === PhoneStatus.VALID ? text(sale.customer_name, 200) : null,
    phone_e164: phone.e164,
    phone_status: phone.status,
    total_amount: finite(sale.total_amount),
    discount_amount: finite(sale.discount_amount),
    line_count: lines.length,
    attributes: sale.attributes ?? null,
    lines,
  }
  // The change marker moves on every touch; only stored data decides "changed".
  const { lines: _lines, ...header } = data
  return {
    external_id: externalId,
    ...header,
    lines,
    external_cursor: text(sale.cursor, 100),
    raw_hash: hashOf(data),
  }
}

export async function upsertSalesPage(
  db: SqlExecutor,
  scope: Scope,
  sales: ExternalSale[],
  now: Date
): Promise<SalesPageResult> {
  const result: SalesPageResult = {
    bills: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    lines: 0,
    skipped: 0,
    valid_phone: 0,
    invalid_phone: 0,
    blank_phone: 0,
  }

  // Last occurrence wins when a page repeats a bill.
  const byKey = new Map<string, SaleRow>()
  for (const sale of sales) {
    const row = toSaleRow(sale)
    if (!row) {
      result.skipped++
      continue
    }
    byKey.set(row.external_id, row)
  }
  if (!byKey.size) {
    return result
  }

  const rows = [...byKey.values()]
  result.bills = rows.length
  for (const row of rows) {
    result[`${row.phone_status}_phone`]++
  }

  const existing = new Map(
    rowsOf(
      await db.execute(
        `SELECT id, external_id, raw_hash FROM integration_external_sale
          WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL
            AND external_id IN (SELECT jsonb_array_elements_text(?::jsonb))`,
        [scope.seller_id, scope.provider_id, JSON.stringify(rows.map((row) => row.external_id))]
      )
    ).map((row) => [String(row.external_id), { id: String(row.id), hash: String(row.raw_hash) }])
  )

  const write: (SaleRow & { id: string })[] = []
  const unchangedIds: string[] = []
  for (const row of rows) {
    const previous = existing.get(row.external_id)
    if (!previous) {
      write.push({ ...row, id: generateEntityId(undefined, "intsale") })
      result.created++
    } else if (previous.hash !== row.raw_hash) {
      write.push({ ...row, id: previous.id })
      result.updated++
    } else {
      unchangedIds.push(previous.id)
      result.unchanged++
    }
  }

  if (unchangedIds.length) {
    await db.execute(
      `UPDATE integration_external_sale SET last_seen_at = ?::timestamptz
        WHERE id IN (SELECT jsonb_array_elements_text(?::jsonb))`,
      [now.toISOString(), JSON.stringify(unchangedIds)]
    )
  }
  if (!write.length) {
    return result
  }

  const headers = write.map(({ lines: _lines, ...header }) => header)
  // The id that actually holds each key (a concurrent insert can win the race).
  const saved = rowsOf(
    await db.execute(
      `
      WITH incoming AS (
        SELECT * FROM jsonb_to_recordset(?::jsonb) AS x(
          id text, external_id text, location_external_id text, document_number text,
          kind text, bill_date text, billed_at timestamptz, customer_code text,
          customer_name text, phone_e164 text, phone_status text, total_amount numeric,
          discount_amount numeric, line_count integer, attributes jsonb,
          external_cursor text, raw_hash text
        )
      )
      INSERT INTO integration_external_sale (
        id, seller_id, provider_id, external_id, location_external_id, document_number,
        kind, bill_date, billed_at, customer_code, customer_name, phone_e164, phone_status,
        total_amount, raw_total_amount, discount_amount, raw_discount_amount, line_count,
        attributes, external_cursor, raw_hash, last_seen_at, created_at, updated_at
      )
      SELECT x.id, ?, ?, x.external_id, x.location_external_id, x.document_number,
        x.kind, x.bill_date, x.billed_at, x.customer_code, x.customer_name, x.phone_e164,
        x.phone_status, x.total_amount, ${RAW_NUMBER("total_amount")}, x.discount_amount,
        ${RAW_NUMBER("discount_amount")}, x.line_count, x.attributes, x.external_cursor,
        x.raw_hash, ?::timestamptz, now(), now()
      FROM incoming x
      ON CONFLICT (seller_id, provider_id, external_id) WHERE deleted_at IS NULL
      DO UPDATE SET
        location_external_id = EXCLUDED.location_external_id,
        document_number = EXCLUDED.document_number,
        kind = EXCLUDED.kind,
        bill_date = EXCLUDED.bill_date,
        billed_at = EXCLUDED.billed_at,
        customer_code = EXCLUDED.customer_code,
        customer_name = EXCLUDED.customer_name,
        phone_e164 = EXCLUDED.phone_e164,
        phone_status = EXCLUDED.phone_status,
        total_amount = EXCLUDED.total_amount,
        raw_total_amount = EXCLUDED.raw_total_amount,
        discount_amount = EXCLUDED.discount_amount,
        raw_discount_amount = EXCLUDED.raw_discount_amount,
        line_count = EXCLUDED.line_count,
        attributes = EXCLUDED.attributes,
        external_cursor = EXCLUDED.external_cursor,
        raw_hash = EXCLUDED.raw_hash,
        last_seen_at = EXCLUDED.last_seen_at,
        updated_at = now()
      RETURNING id, external_id
      `,
      [JSON.stringify(headers), scope.seller_id, scope.provider_id, now.toISOString()]
    )
  )
  const idByKey = new Map(saved.map((row) => [String(row.external_id), String(row.id)]))

  const saleIds = [...new Set(idByKey.values())]
  await db.execute(
    `DELETE FROM integration_external_sale_line
      WHERE sale_id IN (SELECT jsonb_array_elements_text(?::jsonb))`,
    [JSON.stringify(saleIds)]
  )

  const lines = write.flatMap((sale) => {
    const saleId = idByKey.get(sale.external_id)
    return saleId
      ? sale.lines.map((line) => ({
          id: generateEntityId(undefined, "intsalel"),
          sale_id: saleId,
          ...line,
        }))
      : []
  })
  if (lines.length) {
    await db.execute(
      `
      INSERT INTO integration_external_sale_line (
        id, sale_id, seller_id, provider_id, line_no, item_external_id, item_name, quantity,
        unit_price, raw_unit_price, mrp, raw_mrp, amount, raw_amount, attributes,
        created_at, updated_at
      )
      SELECT x.id, x.sale_id, ?, ?, x.line_no, x.item_external_id, x.item_name, x.quantity,
        x.unit_price, ${RAW_NUMBER("unit_price")}, x.mrp, ${RAW_NUMBER("mrp")},
        x.amount, ${RAW_NUMBER("amount")}, x.attributes, now(), now()
      FROM jsonb_to_recordset(?::jsonb) AS x(
        id text, sale_id text, line_no integer, item_external_id text, item_name text,
        quantity real, unit_price numeric, mrp numeric, amount numeric, attributes jsonb
      )
      `,
      [scope.seller_id, scope.provider_id, JSON.stringify(lines)]
    )
  }
  result.lines = lines.length

  return result
}

export type SalesSummaryCounts = {
  days: number
  bills: number
  valid_phone: number
  invalid_phone: number
  blank_phone: number
  first_bill_date: string | null
  last_bill_date: string | null
  by_location: { location_external_id: string; bills: number; valid_phone: number }[]
  by_day: { bill_date: string; bills: number; valid_phone: number }[]
}

/**
 * Coverage counts over staged bills from `from_date` (inclusive). Numbers
 * only; no personal data leaves this function.
 */
export async function salesSummary(
  db: SqlExecutor,
  scope: Scope,
  fromDate: string,
  days: number
): Promise<SalesSummaryCounts> {
  const params = [scope.seller_id, scope.provider_id, fromDate]
  const where = `seller_id = ? AND provider_id = ? AND deleted_at IS NULL AND bill_date >= ?`

  const [totals] = rowsOf(
    await db.execute(
      `SELECT count(*) AS bills,
          count(*) FILTER (WHERE phone_status = 'valid') AS valid_phone,
          count(*) FILTER (WHERE phone_status = 'invalid') AS invalid_phone,
          count(*) FILTER (WHERE phone_status = 'blank') AS blank_phone,
          min(bill_date) AS first_bill_date, max(bill_date) AS last_bill_date
        FROM integration_external_sale WHERE ${where}`,
      params
    )
  )
  const byLocation = rowsOf(
    await db.execute(
      `SELECT location_external_id, count(*) AS bills,
          count(*) FILTER (WHERE phone_status = 'valid') AS valid_phone
        FROM integration_external_sale WHERE ${where}
        GROUP BY location_external_id ORDER BY count(*) DESC`,
      params
    )
  )
  const byDay = rowsOf(
    await db.execute(
      `SELECT bill_date, count(*) AS bills,
          count(*) FILTER (WHERE phone_status = 'valid') AS valid_phone
        FROM integration_external_sale WHERE ${where}
        GROUP BY bill_date ORDER BY bill_date`,
      params
    )
  )

  const num = (value: string | number | null | undefined) => Number(value ?? 0) || 0
  return {
    days,
    bills: num(totals?.bills),
    valid_phone: num(totals?.valid_phone),
    invalid_phone: num(totals?.invalid_phone),
    blank_phone: num(totals?.blank_phone),
    first_bill_date: totals?.first_bill_date ? String(totals.first_bill_date) : null,
    last_bill_date: totals?.last_bill_date ? String(totals.last_bill_date) : null,
    by_location: byLocation.map((row) => ({
      location_external_id: String(row.location_external_id),
      bills: num(row.bills),
      valid_phone: num(row.valid_phone),
    })),
    by_day: byDay.map((row) => ({
      bill_date: String(row.bill_date),
      bills: num(row.bills),
      valid_phone: num(row.valid_phone),
    })),
  }
}

/** A sale line of a listed item on a bill with a valid mobile number (refill reminders). */
export type ReachableSaleLine = {
  sale_id: string
  phone_e164: string
  customer_code: string | null
  customer_name: string | null
  bill_date: string
  location_external_id: string
  kind: string
  attributes: Record<string, unknown> | null
  item_external_id: string
  quantity: number
}

/**
 * Lines of the given items on bills since `fromDate` (`YYYY-MM-DD`) that carry
 * a valid mobile number, oldest first per phone. Feeds the refill cadence.
 */
export async function listReachableSaleLines(
  db: SqlExecutor,
  scope: Scope,
  itemExternalIds: string[],
  fromDate: string
): Promise<ReachableSaleLine[]> {
  if (!itemExternalIds.length) {
    return []
  }
  const rows = (await db.execute(
    `SELECT s.id AS sale_id, s.phone_e164, s.customer_code, s.customer_name, s.bill_date,
        s.location_external_id, s.kind, s.attributes, l.item_external_id, l.quantity
      FROM integration_external_sale_line l
      JOIN integration_external_sale s ON s.id = l.sale_id AND s.deleted_at IS NULL
      WHERE l.seller_id = ? AND l.provider_id = ? AND l.deleted_at IS NULL
        AND s.phone_status = 'valid' AND s.phone_e164 IS NOT NULL
        AND s.bill_date >= ?
        AND l.item_external_id IN (SELECT jsonb_array_elements_text(?::jsonb))
      ORDER BY s.phone_e164, s.bill_date, s.id, l.line_no`,
    [scope.seller_id, scope.provider_id, fromDate, JSON.stringify(itemExternalIds)]
  )) as Record<string, unknown>[]
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    sale_id: String(row.sale_id),
    phone_e164: String(row.phone_e164),
    customer_code: (row.customer_code as string | null) ?? null,
    customer_name: (row.customer_name as string | null) ?? null,
    bill_date: String(row.bill_date),
    location_external_id: String(row.location_external_id),
    kind: String(row.kind),
    attributes: (row.attributes as Record<string, unknown> | null) ?? null,
    item_external_id: String(row.item_external_id),
    quantity: Number(row.quantity),
  }))
}

/**
 * Days with at least one bill since `fromDate` (`YYYY-MM-DD`), per phone, for
 * the given phones. Phones with no bills are left out.
 */
export async function countBillDaysByPhone(
  db: SqlExecutor,
  scope: Scope,
  phones: string[],
  fromDate: string
): Promise<Map<string, number>> {
  if (!phones.length) {
    return new Map()
  }
  const rows = (await db.execute(
    `SELECT phone_e164, COUNT(DISTINCT bill_date) AS days
      FROM integration_external_sale
      WHERE seller_id = ? AND provider_id = ? AND deleted_at IS NULL
        AND bill_date >= ?
        AND phone_e164 IN (SELECT jsonb_array_elements_text(?::jsonb))
      GROUP BY phone_e164`,
    [scope.seller_id, scope.provider_id, fromDate, JSON.stringify(phones)]
  )) as Record<string, unknown>[]
  return new Map((Array.isArray(rows) ? rows : []).map((row) => [String(row.phone_e164), Number(row.days)]))
}
