import { IEventBusModuleService, ILockingModule } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  IntegrationSalesRequest,
  IntegrationSyncRunDTO,
  IntegrationSyncRunStatus,
  IntegrationSyncStream,
  IntegrationSyncTrigger,
  MercurModules,
} from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type { IntegrationSyncRunRow } from "../../../modules/integration/service"
import {
  IntegrationSyncError,
  toSyncRunError,
  toSyncRunLogMessage,
} from "../../../modules/integration/utils/integration-error"
import { IntegrationWorkflowEvents } from "../../events"
import {
  addDays,
  backfillCursor,
  backfillResumeAfter,
  dateRange,
  istDate,
  resolveSalesBackfillRange,
  SALES_RESYNC_DAYS,
} from "../utils/sales-dates"
import { syncLockKey } from "../utils/sync-lock"
import { maxCursor } from "./sync-integration-catalog-stream"

export type SalesSyncStream =
  | IntegrationSyncStream.SALES
  | IntegrationSyncStream.SALES_RESYNC
  | IntegrationSyncStream.SALES_BACKFILL

export type SyncIntegrationSalesStepInput = {
  seller_id: string
  provider_id: string
  stream: SalesSyncStream
  trigger: IntegrationSyncTrigger
  /** A run already created by the API (manual trigger); otherwise one is created. */
  run_id?: string
  /** Backfill only; defaults to the 180 days ending yesterday (India time). */
  from_date?: string
  to_date?: string
}

export type SyncIntegrationSalesStepOutput = {
  run: IntegrationSyncRunDTO | null
  already_running: boolean
}

/** All sales streams write the same bills, so they share one lock. */
export const salesLockKey = (sellerId: string, providerId: string) =>
  syncLockKey(sellerId, providerId, "sales")

const LOCK_EXPIRE_SECONDS = 30 * 60
/** Per date or per delta pull; a busy store's day of bills is 1-2 pages of 500. */
const MAX_PAGES = 500

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Gap between provider calls during a backfill (default 1000 ms, about one
 * call per second against a live ERP). Set INTEGRATION_SALES_BACKFILL_PAUSE_MS
 * to change it; tests use 0.
 */
const backfillPauseMs = (): number => {
  const value = Number(process.env.INTEGRATION_SALES_BACKFILL_PAUSE_MS)
  return Number.isFinite(value) && value >= 0 ? value : 1000
}

type Counts = Record<string, number>

const addCounts = (total: Counts, page: Record<string, number>) => {
  for (const [key, value] of Object.entries(page)) {
    total[key] = (total[key] ?? 0) + value
  }
}

/**
 * Pull POS bills into staging (D-053). Three modes share this step:
 *
 * - `sales` (delta): bills changed since the stored cursor (the provider's
 *   change marker). With no cursor yet it pulls yesterday and today by date
 *   and seeds the cursor. The cursor advances only after a successful run.
 * - `sales_resync`: re-pulls the last 3 bill dates, for corrections whose
 *   change marker didn't move. Leaves the delta cursor alone.
 * - `sales_backfill`: a bill-date range, one day at a time, about one call
 *   per second. Progress is saved after every day, so a failed or stopped
 *   backfill of the same range resumes where it stopped.
 *
 * Each page is fetched outside a transaction and staged in one. Failures are
 * recorded on the run, not thrown. A successful run emits
 * `integration.sales_synced`.
 */
export const syncIntegrationSalesStep = createStep(
  "sync-integration-sales",
  async (input: SyncIntegrationSalesStepInput, { container }) => {
    const service = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
    const locking = container.resolve<ILockingModule>(Modules.LOCKING)
    const scope = { seller_id: input.seller_id, provider_id: input.provider_id }

    const key = salesLockKey(input.seller_id, input.provider_id)
    const ownerId = `${key}:${Date.now()}:${Math.random().toString(36).slice(2)}`

    try {
      await locking.acquire(key, { ownerId, expire: LOCK_EXPIRE_SECONDS })
    } catch {
      if (input.run_id) {
        await service.updateIntegrationSyncRuns({
          id: input.run_id,
          status: IntegrationSyncRunStatus.FAILED,
          error: "Another sales sync was already running.",
          finished_at: new Date(),
        })
      }
      return new StepResponse<SyncIntegrationSalesStepOutput>({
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
              stream: input.stream,
              trigger: input.trigger,
              status: IntegrationSyncRunStatus.RUNNING,
              started_at: new Date(),
            })
      ) as IntegrationSyncRunRow
      const startedAt = new Date(run.started_at)

      const counts: Counts = { pages: 0 }
      let error: string | null = null

      try {
        const connection = await service.requireConnectionInput(
          input.seller_id,
          input.provider_id
        )
        const pause = input.stream === IntegrationSyncStream.SALES_BACKFILL ? backfillPauseMs() : 0

        /** Pull every page of one request; returns the highest change marker seen. */
        const pull = async (
          request: (page: number) => IntegrationSalesRequest
        ): Promise<string | null> => {
          let seen: string | null = null
          let page: number | null = 1
          let pages = 0
          while (page !== null) {
            if (pages >= MAX_PAGES) {
              throw new Error(`Stopped after ${MAX_PAGES} pages; the provider kept reporting more.`)
            }
            if (pause && counts.pages > 0) {
              await sleep(pause)
            }
            const result = await service.fetchExternalSalesPage(
              input.provider_id,
              connection,
              request(page)
            )
            addCounts(counts, await service.stageExternalSalesPage(scope, result.rows, new Date()))
            seen = maxCursor(seen, result.max_cursor)
            counts.pages++
            pages++
            page = result.next_page
            await locking
              .acquire(key, { ownerId, expire: LOCK_EXPIRE_SECONDS })
              .catch(() => undefined)
          }
          return seen
        }

        const byDates = async (dates: string[], afterEach?: (date: string) => Promise<void>) => {
          let seen: string | null = null
          for (const date of dates) {
            seen = maxCursor(seen, await pull((page) => ({ date, page })))
            counts.days = (counts.days ?? 0) + 1
            await afterEach?.(date)
          }
          return seen
        }

        if (input.stream === IntegrationSyncStream.SALES) {
          const stored = await service.retrieveSyncCursor(scope, IntegrationSyncStream.SALES)
          const seen = stored?.cursor
            ? await pull((page) => ({ cursor: stored.cursor as string, page }))
            : await byDates([istDate(startedAt, -1), istDate(startedAt)])
          counts.full = stored?.cursor ? 0 : 1
          await service.saveSyncCursor(scope, IntegrationSyncStream.SALES, {
            cursor: maxCursor(stored?.cursor ?? null, seen),
            full: !stored?.cursor,
            at: startedAt,
          })
        } else if (input.stream === IntegrationSyncStream.SALES_RESYNC) {
          const to = istDate(startedAt, -1)
          await byDates(dateRange(addDays(to, -(SALES_RESYNC_DAYS - 1)), to))
          await service.saveSyncCursor(scope, IntegrationSyncStream.SALES_RESYNC, {
            cursor: to,
            full: true,
            at: startedAt,
          })
        } else {
          let range: ReturnType<typeof resolveSalesBackfillRange>
          try {
            range = resolveSalesBackfillRange(
              { from_date: input.from_date, to_date: input.to_date },
              startedAt
            )
          } catch (e) {
            throw new IntegrationSyncError(
              MedusaError.Types.INVALID_DATA,
              e instanceof Error ? e.message : "Invalid backfill dates."
            )
          }
          const stored = await service.retrieveSyncCursor(
            scope,
            IntegrationSyncStream.SALES_BACKFILL
          )
          const resumeAfter = backfillResumeAfter(stored?.cursor, range)
          const dates = dateRange(range.from_date, range.to_date).filter(
            (date) => !resumeAfter || date > resumeAfter
          )
          counts.resumed = resumeAfter ? 1 : 0
          await byDates(dates, async (date) => {
            // Progress survives a failure later in the range (resume).
            await service.saveSyncCursor(scope, IntegrationSyncStream.SALES_BACKFILL, {
              cursor: backfillCursor(range, date),
              full: false,
              at: startedAt,
            })
          })
          await service.saveSyncCursor(scope, IntegrationSyncStream.SALES_BACKFILL, {
            cursor: backfillCursor(range, range.to_date),
            full: true,
            at: startedAt,
          })
        }
      } catch (e) {
        error = toSyncRunError(e)
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .error(
            `Integration sync "${input.stream}" failed for store ${input.seller_id} / ${input.provider_id}: ${toSyncRunLogMessage(e)}`
          )
      }

      const finished = await service.updateIntegrationSyncRuns({
        id: run.id,
        status: error ? IntegrationSyncRunStatus.FAILED : IntegrationSyncRunStatus.SUCCESS,
        counts,
        error,
        finished_at: new Date(),
      })

      if (!error) {
        await container
          .resolve<IEventBusModuleService>(Modules.EVENT_BUS)
          .emit({
            name: IntegrationWorkflowEvents.SALES_SYNCED,
            data: { ...scope, stream: input.stream, run_id: run.id },
          })
          .catch(() => undefined)
      }

      return new StepResponse<SyncIntegrationSalesStepOutput>({
        run: service.toSyncRunDTO(finished as IntegrationSyncRunRow),
        already_running: false,
      })
    } finally {
      await locking.release(key, { ownerId }).catch(() => undefined)
    }
  }
)
