import { MedusaContainer } from "@medusajs/framework/types"
import {
  IntegrationCapability,
  IntegrationSyncStream,
  IntegrationSyncTrigger,
} from "@mercurjs/types"

import {
  applyIntegrationInventoryWorkflow,
  projectIntegrationProductsWorkflow,
  reconcileIntegrationInventoryWorkflow,
  syncIntegrationCatalogStreamWorkflow,
  syncIntegrationLocationsWorkflow,
  syncIntegrationSalesWorkflow,
} from "../workflows"

export type IntegrationSyncStreamRunInput = {
  seller_id: string
  provider_id: string
  trigger: IntegrationSyncTrigger
  /** A run already created by the API (manual background trigger). */
  run_id?: string
  /** Stream options from a manual request (sales backfill date range). */
  options?: { from_date?: string; to_date?: string }
}

/**
 * A sync stream the scheduled dispatcher runs for every store connection
 * whose provider has `capability`. Later streams (orders) are added here with
 * their own interval.
 */
export type IntegrationSyncStreamDefinition = {
  stream: IntegrationSyncStream
  capability: IntegrationCapability
  /** Run when the latest successful run is older than this. */
  interval_minutes: number
  /** After a failed run, retry sooner than the interval. */
  retry_after_failure_minutes: number
  /**
   * A run still "running" after this long is treated as crashed: it no longer
   * blocks scheduled or manual runs.
   */
  stale_after_minutes: number
  /**
   * Scheduled runs wait until this stream has succeeded once (D-036: the
   * first full catalogue pull against a live ERP is started by a person).
   */
  scheduled_after_success_of?: IntegrationSyncStream
  /**
   * Scheduled runs start only inside this daily window, in India time
   * (hours, `from` inclusive, `to` exclusive). Manual runs ignore it.
   */
  window_ist_hours?: { from: number; to: number }
  /** Streams a manual run of this stream also runs afterwards, in order. */
  manual_then?: IntegrationSyncStream[]
  /** Runs inline in the API request (small) instead of in the background. */
  inline: boolean
  /** Never run by the scheduler, only by a person (e.g. a sales backfill). */
  manual_only?: boolean
  run: (container: MedusaContainer, input: IntegrationSyncStreamRunInput) => Promise<void>
}

const runCatalogStream =
  (stream: IntegrationSyncStream.ITEMS | IntegrationSyncStream.PRICES | IntegrationSyncStream.STOCK) =>
  async (container: MedusaContainer, input: IntegrationSyncStreamRunInput) => {
    await syncIntegrationCatalogStreamWorkflow(container).run({
      input: { ...input, stream },
    })
  }

const runSalesStream =
  (
    stream:
      | IntegrationSyncStream.SALES
      | IntegrationSyncStream.SALES_RESYNC
      | IntegrationSyncStream.SALES_BACKFILL
  ) =>
  async (container: MedusaContainer, input: IntegrationSyncStreamRunInput) => {
    const { options, ...rest } = input
    await syncIntegrationSalesWorkflow(container).run({
      input: { ...rest, stream, from_date: options?.from_date, to_date: options?.to_date },
    })
  }

/** Order matters: items run before prices, whose rows resolve items by sku. */
export const INTEGRATION_SYNC_STREAMS: IntegrationSyncStreamDefinition[] = [
  {
    stream: IntegrationSyncStream.LOCATIONS,
    capability: IntegrationCapability.LOCATIONS,
    interval_minutes: 24 * 60,
    retry_after_failure_minutes: 60,
    stale_after_minutes: 10,
    inline: true,
    run: async (container, input) => {
      await syncIntegrationLocationsWorkflow(container).run({ input })
    },
  },
  {
    stream: IntegrationSyncStream.ITEMS,
    capability: IntegrationCapability.CATALOG,
    interval_minutes: 15,
    retry_after_failure_minutes: 15,
    stale_after_minutes: 60,
    scheduled_after_success_of: IntegrationSyncStream.ITEMS,
    manual_then: [IntegrationSyncStream.PRICES, IntegrationSyncStream.STOCK],
    inline: false,
    run: runCatalogStream(IntegrationSyncStream.ITEMS),
  },
  {
    stream: IntegrationSyncStream.PRICES,
    capability: IntegrationCapability.PRICES,
    interval_minutes: 15,
    retry_after_failure_minutes: 15,
    stale_after_minutes: 60,
    scheduled_after_success_of: IntegrationSyncStream.ITEMS,
    inline: false,
    run: runCatalogStream(IntegrationSyncStream.PRICES),
  },
  {
    stream: IntegrationSyncStream.STOCK,
    capability: IntegrationCapability.STOCK,
    interval_minutes: 5,
    retry_after_failure_minutes: 15,
    stale_after_minutes: 60,
    scheduled_after_success_of: IntegrationSyncStream.ITEMS,
    inline: false,
    run: runCatalogStream(IntegrationSyncStream.STOCK),
  },
  {
    stream: IntegrationSyncStream.PRODUCTS,
    capability: IntegrationCapability.CATALOG,
    interval_minutes: 15,
    retry_after_failure_minutes: 15,
    // A first run creates thousands of products.
    stale_after_minutes: 240,
    // Creating products is a person's first decision, like the first full pull.
    scheduled_after_success_of: IntegrationSyncStream.PRODUCTS,
    manual_then: [IntegrationSyncStream.INVENTORY],
    inline: false,
    run: async (container, input) => {
      await projectIntegrationProductsWorkflow(container).run({ input })
    },
  },
  {
    stream: IntegrationSyncStream.INVENTORY,
    capability: IntegrationCapability.STOCK,
    interval_minutes: 5,
    retry_after_failure_minutes: 5,
    stale_after_minutes: 60,
    // Needs products, and writes nothing a person hasn't started.
    scheduled_after_success_of: IntegrationSyncStream.PRODUCTS,
    inline: false,
    run: async (container, input) => {
      await applyIntegrationInventoryWorkflow(container).run({ input })
    },
  },
  {
    // FR-INT-027: nightly drift check, after the night's stock pulls.
    stream: IntegrationSyncStream.RECONCILE,
    capability: IntegrationCapability.STOCK,
    // Less than a day, so a run at 02:30 doesn't push tomorrow's past the window.
    interval_minutes: 20 * 60,
    retry_after_failure_minutes: 60,
    stale_after_minutes: 60,
    window_ist_hours: { from: 2, to: 5 },
    scheduled_after_success_of: IntegrationSyncStream.INVENTORY,
    inline: false,
    run: async (container, input) => {
      await reconcileIntegrationInventoryWorkflow(container).run({ input })
    },
  },
  // POS bills (D-053). Scheduled sales runs wait for a manual backfill to
  // succeed once (D-036: the first pull from a live ERP is started by a person).
  {
    // Bills changed since the last run, hourly in trading hours.
    stream: IntegrationSyncStream.SALES,
    capability: IntegrationCapability.SALES,
    interval_minutes: 60,
    retry_after_failure_minutes: 30,
    stale_after_minutes: 60,
    window_ist_hours: { from: 7, to: 23 },
    scheduled_after_success_of: IntegrationSyncStream.SALES_BACKFILL,
    inline: false,
    run: runSalesStream(IntegrationSyncStream.SALES),
  },
  {
    // Re-pull the last 3 bill dates at night, for corrections the delta missed.
    stream: IntegrationSyncStream.SALES_RESYNC,
    capability: IntegrationCapability.SALES,
    interval_minutes: 20 * 60,
    retry_after_failure_minutes: 60,
    stale_after_minutes: 120,
    window_ist_hours: { from: 1, to: 4 },
    scheduled_after_success_of: IntegrationSyncStream.SALES_BACKFILL,
    inline: false,
    run: runSalesStream(IntegrationSyncStream.SALES_RESYNC),
  },
  {
    // First load of sales history: manual, off-peak, resumable.
    stream: IntegrationSyncStream.SALES_BACKFILL,
    capability: IntegrationCapability.SALES,
    interval_minutes: 0,
    retry_after_failure_minutes: 0,
    stale_after_minutes: 240,
    manual_only: true,
    inline: false,
    run: runSalesStream(IntegrationSyncStream.SALES_BACKFILL),
  },
]

export const findSyncStream = (
  stream: string
): IntegrationSyncStreamDefinition | undefined =>
  INTEGRATION_SYNC_STREAMS.find((definition) => definition.stream === stream)
