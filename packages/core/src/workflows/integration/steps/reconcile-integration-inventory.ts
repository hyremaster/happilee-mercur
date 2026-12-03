import { ILockingModule } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  IntegrationStockDrift,
  IntegrationSyncRunDTO,
  IntegrationSyncRunStatus,
  IntegrationSyncStream,
  IntegrationSyncTrigger,
  MercurModules,
} from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type { IntegrationSyncRunRow } from "../../../modules/integration/service"
import {
  toSyncRunError,
  toSyncRunLogMessage,
} from "../../../modules/integration/utils/integration-error"
import { toDefaultBuffer } from "../utils/project-inventory"
import { reconcileInventoryPage } from "../utils/reconcile-inventory"
import { syncLockKey } from "../utils/sync-lock"

export type ReconcileIntegrationInventoryStepInput = {
  seller_id: string
  provider_id: string
  trigger: IntegrationSyncTrigger
  /** A run already created by the API (manual trigger); otherwise one is created. */
  run_id?: string
}

export type ReconcileIntegrationInventoryStepOutput = {
  run: IntegrationSyncRunDTO | null
  already_running: boolean
}

const LOCK_EXPIRE_SECONDS = 30 * 60
const PAGE_SIZE = 200
/** Drifts kept on the run for the panel, largest first. */
export const MAX_REPORTED_DRIFTS = 50

const byLargestDrift = (a: IntegrationStockDrift, b: IntegrationStockDrift) =>
  Math.abs(b.expected - b.actual) - Math.abs(a.expected - a.actual) ||
  a.item_external_id.localeCompare(b.item_external_id)

/**
 * Nightly reconciliation (FR-INT-027): compare every managed inventory level
 * with staged stock, correct drift and report it. Uses staged data only and
 * never calls the provider. Holds the inventory sync's lock, so the two never
 * write levels at the same time.
 */
export const reconcileIntegrationInventoryStep = createStep(
  "reconcile-integration-inventory",
  async (input: ReconcileIntegrationInventoryStepInput, { container }) => {
    const service = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
    const locking = container.resolve<ILockingModule>(Modules.LOCKING)
    const scope = { seller_id: input.seller_id, provider_id: input.provider_id }

    const key = syncLockKey(input.seller_id, input.provider_id, IntegrationSyncStream.INVENTORY)
    const ownerId = `${key}:reconcile:${Date.now()}:${Math.random().toString(36).slice(2)}`

    try {
      await locking.acquire(key, { ownerId, expire: LOCK_EXPIRE_SECONDS })
    } catch {
      if (input.run_id) {
        await service.updateIntegrationSyncRuns({
          id: input.run_id,
          status: IntegrationSyncRunStatus.FAILED,
          error: "A stock sync was running. Please try again in a few minutes.",
          finished_at: new Date(),
        })
      }
      return new StepResponse<ReconcileIntegrationInventoryStepOutput>({
        run: null,
        already_running: true,
      })
    }

    try {
      const run = (
        input.run_id
          ? await service.retrieveIntegrationSyncRun(input.run_id)
          : await service.createIntegrationSyncRuns({
              ...scope,
              stream: IntegrationSyncStream.RECONCILE,
              trigger: input.trigger,
              status: IntegrationSyncRunStatus.RUNNING,
              started_at: new Date(),
            })
      ) as IntegrationSyncRunRow

      const counts: Record<string, number> = { checked: 0, drifted: 0, corrected: 0, failed: 0 }
      const drifts: IntegrationStockDrift[] = []
      let error: string | null = null

      try {
        const connection = await service.requireConnectionInput(input.seller_id, input.provider_id)
        const defaultBuffer = toDefaultBuffer(connection.settings.default_buffer)

        const managed = await service.listManagedLocationIds(scope)
        const locations = managed.length
          ? await container.resolve(Modules.STOCK_LOCATION).listStockLocations(
              { id: managed },
              { select: ["id", "name"] }
            )
          : []
        const names = new Map(locations.map((location) => [location.id, location.name]))

        let after = ""
        for (;;) {
          const items = await service.listReconcileItemsPage(scope, defaultBuffer, after, PAGE_SIZE)
          if (!items.length) {
            break
          }
          const page = await reconcileInventoryPage(container, service, scope, items, managed, names)
          counts.checked += page.checked
          counts.drifted += page.drifted
          counts.corrected += page.corrected
          counts.failed += page.failed
          drifts.push(...page.drifts)
          // Keep only the largest, so memory stays flat on big catalogues.
          if (drifts.length > MAX_REPORTED_DRIFTS * 4) {
            drifts.sort(byLargestDrift).splice(MAX_REPORTED_DRIFTS)
          }
          after = items[items.length - 1].external_id
          await locking
            .acquire(key, { ownerId, expire: LOCK_EXPIRE_SECONDS })
            .catch(() => undefined)
        }

        if (counts.failed && !counts.corrected) {
          error = "No stock could be corrected. Please try again later or contact support."
        }
      } catch (e) {
        error = toSyncRunError(e)
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .error(
            `Stock reconciliation failed for store ${input.seller_id} / ${input.provider_id}: ${toSyncRunLogMessage(e)}`
          )
      }

      const finished = await service.updateIntegrationSyncRuns({
        id: run.id,
        status: error ? IntegrationSyncRunStatus.FAILED : IntegrationSyncRunStatus.SUCCESS,
        counts,
        details: { drifts: drifts.sort(byLargestDrift).slice(0, MAX_REPORTED_DRIFTS) },
        error,
        finished_at: new Date(),
      })

      return new StepResponse<ReconcileIntegrationInventoryStepOutput>({
        run: service.toSyncRunDTO(finished as IntegrationSyncRunRow),
        already_running: false,
      })
    } finally {
      await locking.release(key, { ownerId }).catch(() => undefined)
    }
  }
)
