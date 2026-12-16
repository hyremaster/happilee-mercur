import {
  createInventoryLevelsWorkflow,
  updateInventoryLevelsWorkflow,
} from "@medusajs/core-flows"
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { IntegrationStockDrift } from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import { toSyncRunLogMessage } from "../../../modules/integration/utils/integration-error"
import type { ReconcileItem } from "../../../modules/integration/utils/inventory-staging"
import { notifyRestockedInventoryItems } from "../../marketplace-profile/utils/notify-back-in-stock"

type Scope = { seller_id: string; provider_id: string }

export type ReconcileCounts = {
  /** Item × branch pairs compared (a pair with no level and nothing to stock is skipped). */
  checked: number
  drifted: number
  corrected: number
  failed: number
}

export type ReconcilePageResult = ReconcileCounts & { drifts: IntegrationStockDrift[] }

type LevelTarget = { inventory_item_id: string; location_id: string; stocked_quantity: number }

/**
 * What each managed branch should hold for one item. Rows are in id order and
 * a later row wins, the same rule the inventory sync uses, so the two agree
 * when two outlets map to one branch.
 */
export function expectedByLocation(item: ReconcileItem): Map<string, number> {
  const expected = new Map<string, number>()
  for (const row of item.rows) {
    if (row.target_location_id) {
      expected.set(row.target_location_id, row.available)
    }
  }
  return expected
}

/**
 * Compare Medusa inventory levels with staged stock for a page of items, put
 * back the staged figure where they differ, and report each difference.
 *
 * Only branches the integration manages are compared, so locations the vendor
 * runs outside the provider are never touched. Reservations are not touched:
 * the sync owns `stocked_quantity` only. A sale fulfilled in Medusa before the
 * provider has billed it shows as drift and is put back; the provider's lower
 * stock replaces it on the next sync once the bill reaches HQ.
 */
export async function reconcileInventoryPage(
  container: MedusaContainer,
  service: IntegrationModuleService,
  scope: Scope,
  items: ReconcileItem[],
  managedLocationIds: string[],
  locationNames: Map<string, string>
): Promise<ReconcilePageResult> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const result: ReconcilePageResult = { checked: 0, drifted: 0, corrected: 0, failed: 0, drifts: [] }
  if (!items.length || !managedLocationIds.length) {
    return result
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: variants } = await query.graph({
    entity: "variant",
    fields: ["id", "inventory_items.inventory_item_id"],
    filters: { id: items.map((item) => item.variant_id) },
  })
  const inventoryItemByVariant = new Map(
    (variants as unknown as { id: string; inventory_items?: { inventory_item_id: string }[] }[]).map(
      (variant) => [variant.id, variant.inventory_items?.[0]?.inventory_item_id]
    )
  )

  const inventoryItemIds = [...new Set([...inventoryItemByVariant.values()].filter((id): id is string => !!id))]
  if (!inventoryItemIds.length) {
    return result
  }
  const levels = await container.resolve(Modules.INVENTORY).listInventoryLevels({
    inventory_item_id: inventoryItemIds,
    location_id: managedLocationIds,
  })
  const levelOf = new Map(
    levels.map((level) => [`${level.inventory_item_id}:${level.location_id}`, Number(level.stocked_quantity)])
  )

  // The inventory sync's record for every item handled, written once per page.
  const applied: { id: string; synced_stock: number | null; synced_stock_location_id: string | null }[] = []
  // Only rows whose record differs, so a clean night writes nothing.
  const recordOf = (item: ReconcileItem) =>
    item.rows
      .map((row) => ({
        id: row.id,
        synced_stock: row.target_location_id ? row.available : null,
        synced_stock_location_id: row.target_location_id,
        was: row,
      }))
      .filter(
        ({ synced_stock, synced_stock_location_id, was }) =>
          synced_stock !== was.synced_stock || synced_stock_location_id !== was.synced_stock_location_id
      )
      .map(({ id, synced_stock, synced_stock_location_id }) => ({ id, synced_stock, synced_stock_location_id }))

  const restocked: Array<{ inventory_item_id: string; location_id: string; seller_id: string }> = []

  for (const item of items) {
    const inventoryItemId = inventoryItemByVariant.get(item.variant_id)
    if (!inventoryItemId) {
      continue
    }
    const expected = expectedByLocation(item)
    const creates: LevelTarget[] = []
    const updates: LevelTarget[] = []
    const drifts: IntegrationStockDrift[] = []
    const itemRestocked: Array<{ inventory_item_id: string; location_id: string; seller_id: string }> = []

    for (const locationId of managedLocationIds) {
      const key = `${inventoryItemId}:${locationId}`
      const hasLevel = levelOf.has(key)
      const want = expected.get(locationId) ?? 0
      if (!hasLevel && want === 0) {
        continue
      }
      result.checked++
      const actual = hasLevel ? (levelOf.get(key) as number) : 0
      if (actual === want) {
        continue
      }
      const target = { inventory_item_id: inventoryItemId, location_id: locationId, stocked_quantity: want }
      ;(hasLevel ? updates : creates).push(target)
      if (actual <= 0 && want > 0) {
        itemRestocked.push({
          inventory_item_id: inventoryItemId,
          location_id: locationId,
          seller_id: scope.seller_id,
        })
      }
      drifts.push({
        item_external_id: item.external_id,
        item_name: item.name,
        sku: item.sku,
        location_name: locationNames.get(locationId) ?? null,
        expected: want,
        actual,
      })
    }

    result.drifted += drifts.length
    result.drifts.push(...drifts)

    if (!drifts.length) {
      applied.push(...recordOf(item))
      continue
    }

    try {
      if (creates.length) {
        await createInventoryLevelsWorkflow(container).run({ input: { inventory_levels: creates } })
      }
      if (updates.length) {
        await updateInventoryLevelsWorkflow(container).run({ input: { updates } })
      }
      applied.push(...recordOf(item))
      result.corrected += drifts.length
      if (itemRestocked.length) {
        restocked.push(...itemRestocked)
      }
    } catch (e) {
      result.failed += drifts.length
      logger.error(
        `Stock reconciliation failed for item ${item.external_id} of store ${scope.seller_id} / ${scope.provider_id}: ${toSyncRunLogMessage(e)}`
      )
    }
  }

  // Keep the inventory sync's record in step, so it doesn't rewrite on its next run.
  await service.recordAppliedStock(scope, applied)
  if (restocked.length) {
    await notifyRestockedInventoryItems(container, restocked)
  }
  return result
}
