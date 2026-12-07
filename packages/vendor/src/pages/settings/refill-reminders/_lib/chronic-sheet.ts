// Copy of @mercurjs/core workflows/refill-reminder/utils/chronic-sheet.ts (the
// panel parses the sheet in the browser and sends only item codes). Keep in sync.
export type RefillItemImportRow = {
  item_external_id: string
  group_key?: string | null
  default_cycle_days?: number | null
  note?: string | null
}

/** Rows and cells of a CSV text (RFC 4180: quoted cells, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const source = text.replace(/^﻿/, "")
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ",") {
      row.push(cell)
      cell = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") {
        i++
      }
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else {
      cell += ch
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""))
}

const COLUMNS = {
  code: /^(item[ _]?code|item[ _]?id|item_external_id|code)$/i,
  chronic: /^(is[ _]?)?chronic$/i,
  group: /^(group|group[ _]?key)$/i,
  cycle: /^(default[ _]?cycle[ _]?days|cycle[ _]?days)$/i,
  note: /^note$/i,
}

const YES = /^y(es?)?$|^true$|^1$/i

export type ChronicSheetResult = {
  rows: RefillItemImportRow[]
  /** Data rows in the sheet. */
  total: number
  /** Rows left out because they aren't marked chronic (when the sheet has that column). */
  not_chronic: number
  /** Rows with an unreadable interval; imported without one. */
  bad_cycle_days: number
}

/**
 * Turn a chronic-medicine sheet into import rows. Needs an item code column
 * ("Item code"); when the sheet has an "Is Chronic" column only rows marked
 * yes are kept, otherwise every row is. Optional columns: "Group",
 * "Default cycle days", "Note".
 */
export function chronicRowsFromCsv(text: string): ChronicSheetResult {
  const [header, ...data] = parseCsv(text)
  const at = (pattern: RegExp) => (header ?? []).findIndex((h) => pattern.test(h.trim()))
  const codeAt = at(COLUMNS.code)
  if (codeAt < 0) {
    throw new Error('The sheet needs an "Item code" column.')
  }
  const chronicAt = at(COLUMNS.chronic)
  const groupAt = at(COLUMNS.group)
  const cycleAt = at(COLUMNS.cycle)
  const noteAt = at(COLUMNS.note)

  const result: ChronicSheetResult = { rows: [], total: 0, not_chronic: 0, bad_cycle_days: 0 }
  for (const cells of data) {
    const value = (index: number) => (index >= 0 ? (cells[index] ?? "").trim() : "")
    const code = value(codeAt)
    if (!code) {
      continue
    }
    result.total++
    if (chronicAt >= 0 && !YES.test(value(chronicAt))) {
      result.not_chronic++
      continue
    }
    const row: RefillItemImportRow = { item_external_id: code }
    if (value(groupAt)) {
      row.group_key = value(groupAt)
    }
    if (value(cycleAt)) {
      const days = Number(value(cycleAt))
      if (Number.isInteger(days) && days >= 7 && days <= 365) {
        row.default_cycle_days = days
      } else {
        result.bad_cycle_days++
      }
    }
    if (value(noteAt)) {
      row.note = value(noteAt).slice(0, 500)
    }
    result.rows.push(row)
  }
  return result
}
