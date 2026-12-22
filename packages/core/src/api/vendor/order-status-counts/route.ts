import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { DEFAULT_STORE_ORDER_STATUSES, MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { resolveStoreStockMode } from "../../../workflows/marketplace-profile/utils/store-stock-mode"
import { countOrdersByStatus } from "../orders/order-pool"
import { allowedLocationIds, listReadableOrderIds } from "../../utils/vendor-access/branch-scope"

/**
 * GET /vendor/order-status-counts?since=ISO
 *
 * Orders per store status for the Orders page: every order still in progress,
 * whatever its date, plus delivered and cancelled ones since `since` (default:
 * the last 24 hours). Also the oldest order waiting on its first status, the
 * store's active statuses (as set in onboarding, else the defaults) and who
 * owns its stock.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const sinceParam = typeof req.query.since === "string" ? new Date(req.query.since) : null
  const since = sinceParam && !Number.isNaN(sinceParam.getTime()) ? sinceParam : new Date(Date.now() - 86_400_000)

  const allowedLocations = allowedLocationIds(req)
  const readableIds = allowedLocations
    ? Array.from(await listReadableOrderIds(req.scope, sellerId, allowedLocations))
    : null

  const countsPromise = countOrdersByStatus(req.scope, sellerId, since, readableIds)
  const stockModePromise = resolveStoreStockMode(req.scope, sellerId)
  const profile = req.scope.resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
  const [storeProfile] = await profile.listStoreProfiles({ seller_id: sellerId })
  const configured = storeProfile
    ? await profile.listStoreOrderStatuses({ store_profile_id: storeProfile.id, is_active: true })
    : []
  const statuses = (configured.length ? configured : DEFAULT_STORE_ORDER_STATUSES.filter((s) => s.is_active))
    .map((s) => ({ status: s.status, display_name: s.display_name, color: s.color ?? null, rank: s.rank }))
    .sort((a, b) => a.rank - b.rank)
  const [stock_mode, { counts, oldestPlacedAt }] = await Promise.all([stockModePromise, countsPromise])
  res.json({
    counts,
    oldest_placed_at: oldestPlacedAt ? oldestPlacedAt.toISOString() : null,
    statuses,
    stock_mode,
  })
}
