import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../modules/search"
import { TREND_SIGNAL_RETENTION_DAYS } from "../modules/search/utils/trending"
import { syncSearchIndexWorkflow } from "../workflows/search"

const QUERY_STATS_RETENTION_DAYS = 180

/**
 * Nightly full rebuild of the search index (zero-downtime swap). Repairs
 * anything event-driven sync missed: deleted variants, prices or stock rows,
 * buffered events lost on restart, renamed brands. Also prunes old per-store
 * query statistics and trending picks. Set SEARCH_RECONCILE_ENABLED=false to turn it off.
 */
export default async function reconcileSearchIndexJob(container: MedusaContainer) {
  if (process.env.SEARCH_RECONCILE_ENABLED === "false") {
    return
  }
  const search = container.resolve<SearchModuleService>(MercurModules.SEARCH)
  if (!search.isEnabled()) {
    return
  }
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  try {
    const { result } = await syncSearchIndexWorkflow(container).run({ input: {} })
    logger.info(`[search] nightly reconcile: ${JSON.stringify(result)}`)
    const pruned = await search.pruneQueryStats(QUERY_STATS_RETENTION_DAYS)
    if (pruned) {
      logger.info(`[search] pruned ${pruned} query stat rows`)
    }
    const prunedPicks = await search.pruneTrendSignals(TREND_SIGNAL_RETENTION_DAYS)
    if (prunedPicks) {
      logger.info(`[search] pruned ${prunedPicks} trending pick rows`)
    }
  } catch (err) {
    logger.warn(
      `[search] nightly reconcile failed: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export const config = {
  name: "reconcile-search-index",
  // 21:30 UTC = 03:00 IST, the quietest hour.
  schedule: "30 21 * * *",
}
