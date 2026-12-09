import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules, RefillItemFlag, RefillItemSource } from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type RefillReminderModuleService from "../../../modules/refill-reminder/service"

export type RefillItemImportRow = {
  item_external_id: string
  group_key?: string | null
  default_cycle_days?: number | null
  note?: string | null
}

export type RefillItemImportResult = {
  imported: number
  updated: number
  deactivated: number
  flagged: number
  /** Codes not among the store's staged items for this provider; skipped. */
  unknown_items: string[]
}

const CHUNK = 1000

const chunks = <T>(values: T[]) =>
  Array.from({ length: Math.ceil(values.length / CHUNK) }, (_, i) => values.slice(i * CHUNK, (i + 1) * CHUNK))

/**
 * Load a pharmacist-marked chronic list (D-052). Each code must be one of the
 * store's staged items for the provider; its name and controlled-medicine flag
 * come from there. Left-out fields keep their current value. `replace` turns
 * off listed items that aren't in this import (they stay, for history).
 */
export async function importRefillItems(
  container: MedusaContainer,
  input: { seller_id: string; provider_id: string; mode: "merge" | "replace"; rows: RefillItemImportRow[] }
): Promise<RefillItemImportResult> {
  const integration = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
  const refill = container.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const scope = { seller_id: input.seller_id, provider_id: input.provider_id }

  // Last row wins for a repeated code; order of first appearance is kept.
  const rows = new Map<string, RefillItemImportRow>()
  for (const row of input.rows) {
    rows.set(row.item_external_id, { ...rows.get(row.item_external_id), ...row })
  }
  const codes = [...rows.keys()]

  const staged = new Map<string, { name: string; attributes: Record<string, unknown> | null }>()
  for (const part of chunks(codes)) {
    const found = await integration.listIntegrationExternalItems(
      { ...scope, external_id: part },
      { select: ["external_id", "name", "attributes"], take: null }
    )
    for (const item of found as { external_id: string; name: string; attributes: Record<string, unknown> | null }[]) {
      staged.set(item.external_id, { name: item.name, attributes: item.attributes })
    }
  }

  const existing = new Map<string, { id: string }>()
  for (const part of chunks(codes)) {
    const found = await refill.listRefillItems({ ...scope, item_external_id: part }, { select: ["id", "item_external_id"], take: null })
    for (const item of found) {
      existing.set(item.item_external_id, { id: item.id })
    }
  }

  const unknown_items: string[] = []
  const toCreate: Record<string, unknown>[] = []
  const toUpdate: Record<string, unknown>[] = []
  let flagged = 0
  for (const [code, row] of rows) {
    const item = staged.get(code)
    if (!item) {
      unknown_items.push(code)
      continue
    }
    const flag = integration.getControlledClass(input.provider_id, item) as RefillItemFlag | null
    if (flag) {
      flagged++
    }
    const optional = Object.fromEntries(
      (["group_key", "default_cycle_days", "note"] as const)
        .filter((key) => row[key] !== undefined)
        .map((key) => [key, row[key]])
    )
    const current = existing.get(code)
    if (current) {
      toUpdate.push({ id: current.id, item_name: item.name, flag, is_active: true, ...optional })
    } else {
      toCreate.push({
        ...scope,
        item_external_id: code,
        item_name: item.name,
        flag,
        is_active: true,
        source: RefillItemSource.IMPORT,
        ...optional,
      })
    }
  }

  for (const part of chunks(toCreate)) {
    await refill.createRefillItems(part)
  }
  for (const part of chunks(toUpdate)) {
    await refill.updateRefillItems(part)
  }

  let deactivated = 0
  if (input.mode === "replace") {
    const listed = new Set(codes.filter((code) => staged.has(code)))
    const active = await refill.listRefillItems({ ...scope, is_active: true }, { select: ["id", "item_external_id"], take: null })
    const leftOut = active.filter((item) => !listed.has(item.item_external_id))
    for (const part of chunks(leftOut)) {
      await refill.updateRefillItems(part.map((item) => ({ id: item.id, is_active: false })))
    }
    deactivated = leftOut.length
  }

  return { imported: toCreate.length, updated: toUpdate.length, deactivated, flagged, unknown_items }
}
