import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { crossedBoundary } from "./pricing-math"
import { emitProductsChanged, productIdsForPriceLists } from "./store-pricing"

/** How often the job runs, and how far back it looks (with overlap, so a late run misses nothing). */
export const SALE_DATES_JOB_EVERY_MINUTES = 10
const LOOKBACK_MINUTES = 15

type DatedList = { id: string; starts_at?: Date | string | null; ends_at?: Date | string | null }

/** Re-indexes the products of active price lists that started or ended in the last few minutes. */
export async function refreshSearchForSaleDates(container: MedusaContainer, now: Date): Promise<number> {
  const from = new Date(now.getTime() - LOOKBACK_MINUTES * 60_000)
  const lists = (await container
    .resolve(Modules.PRICING)
    .listPriceLists({ status: ["active"] }, { select: ["id", "starts_at", "ends_at"], take: null })) as DatedList[]
  const crossed = lists.filter((l) => crossedBoundary(l, from, now)).map((l) => l.id)
  if (!crossed.length) return 0
  const productIds = await productIdsForPriceLists(container, crossed)
  await emitProductsChanged(container, productIds)
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(`[pricing] refreshed search for ${productIds.length} products of ${crossed.length} sales that started or ended`)
  return productIds.length
}
