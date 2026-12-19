import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { DEFAULT_STORE_ORDER_STATUSES, MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { resolveStoreStockMode } from "../../../workflows/marketplace-profile/utils/store-stock-mode"
import { resolveEffectiveStoreStatus } from "../orders/enrich-vendor-orders"
import { allowedLocationIds, listReadableOrderIds } from "../../utils/vendor-access/branch-scope"

const FINISHED = new Set(["delivered", "cancelled"])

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

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: links } = await query.graph({
    entity: "order_seller",
    fields: ["order_id"],
    filters: { seller_id: sellerId },
  })
  let ids = (links as { order_id: string }[]).map((l) => l.order_id)
  const allowedLocations = allowedLocationIds(req)
  if (allowedLocations) {
    const readable = await listReadableOrderIds(req.scope, sellerId, allowedLocations)
    ids = ids.filter((id) => readable.has(id))
  }

  const profile = req.scope.resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
  const [storeProfile] = await profile.listStoreProfiles({ seller_id: sellerId })
  const configured = storeProfile
    ? await profile.listStoreOrderStatuses({ store_profile_id: storeProfile.id, is_active: true })
    : []
  const statuses = (configured.length ? configured : DEFAULT_STORE_ORDER_STATUSES.filter((s) => s.is_active))
    .map((s) => ({ status: s.status, display_name: s.display_name, color: s.color ?? null, rank: s.rank }))
    .sort((a, b) => a.rank - b.rank)
  const stock_mode = await resolveStoreStockMode(req.scope, sellerId)

  if (!ids.length) {
    return res.json({ counts: {}, oldest_placed_at: null, statuses, stock_mode })
  }

  const [{ data: orders }, extensions] = await Promise.all([
    query.graph({ entity: "order", fields: ["id", "status", "created_at"], filters: { id: ids } }),
    profile.listOrderExtensions({ order_id: ids }, { select: ["order_id", "current_status"], take: null }),
  ])
  const ext = new Map(extensions.map((e) => [e.order_id, e.current_status as string]))

  const counts: Record<string, number> = {}
  let oldestPlaced: Date | null = null
  for (const o of orders as Array<{ id: string; status?: string; created_at: string | Date }>) {
    const status = resolveEffectiveStoreStatus(o.status, ext.get(o.id))
    const created = new Date(o.created_at)
    if (FINISHED.has(status) && created < since) continue
    counts[status] = (counts[status] ?? 0) + 1
    if (status === "order_placed" && (!oldestPlaced || created < oldestPlaced)) oldestPlaced = created
  }
  res.json({ counts, oldest_placed_at: oldestPlaced ? oldestPlaced.toISOString() : null, statuses, stock_mode })
}
