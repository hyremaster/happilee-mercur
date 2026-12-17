import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { findServingBranch } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import {
  evaluateDeliveryAreas,
  NativeDeliveryAreaRow,
} from "../../../../../workflows/marketplace-profile/utils/delivery-area-matcher"
import {
  branchDistanceKm,
  listBranchRoutingStates,
} from "../../../../../workflows/marketplace-profile/utils/branch-coverage"
import { resolveCustomerCoordinates } from "../../../../../workflows/marketplace-profile/utils/pincode-centroids"
import { assertStoreOwnership } from "../../helpers"
import { VendorTestDeliveryAreaType } from "../../validators"

// POST /vendor/store-onboarding/:id/delivery-areas/test — live serviceability
// check for vendors testing pincodes or coordinates in Settings.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorTestDeliveryAreaType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)
  const { postal_code, latitude, longitude } = req.validatedBody

  const location = {
    ...(postal_code ? { postal_code } : {}),
    ...(latitude !== undefined && longitude !== undefined
      ? { latitude, longitude }
      : {}),
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [branchResult, allAreas] = await Promise.all([
    findServingBranch(req.scope, sellerId, location),
    service.listStoreDeliveryAreas(
      { seller_id: sellerId },
      { order: { created_at: "ASC" } }
    ),
  ])

  const activeAreas = (allAreas as unknown as NativeDeliveryAreaRow[]).filter(
    (a) => a.is_active !== false
  )
  const evals = evaluateDeliveryAreas(activeAreas, location)
  const matchedIds = new Set(
    evals.filter((r) => r.is_deliverable).map((r) => r.area_id)
  )
  const matched_areas = activeAreas
    .filter((a) => matchedIds.has(a.id))
    .map((a) => ({
      id: a.id,
      area_name: a.area_name ?? "",
      area_type: a.area_type ?? null,
      stock_location_id: a.stock_location_id ?? null,
    }))

  // Every branch whose area covers the address, nearest first, and why any
  // of them isn't the one the order goes to.
  const branches = await listBranchRoutingStates(req.scope, sellerId)
  const resolved = resolveCustomerCoordinates(location)
  const point =
    resolved.latitude !== undefined && resolved.longitude !== undefined
      ? { latitude: resolved.latitude, longitude: resolved.longitude }
      : null
  const coveringIds = new Set(
    matched_areas.map((a) => a.stock_location_id).filter((id): id is string => !!id)
  )
  const covering_branches = branches
    .filter((b) => coveringIds.has(b.id))
    .map((b) => ({
      id: b.id,
      name: b.name,
      distance_km: branchDistanceKm(b, point),
      skipped: b.skipped,
    }))
    .sort((a, b) => (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity))
  const nearest_branch =
    branches
      .filter((b) => b.skipped !== "online_off" && b.skipped !== "inactive")
      .map((b) => ({ id: b.id, name: b.name, distance_km: branchDistanceKm(b, point) }))
      .filter((b): b is { id: string; name: string; distance_km: number } => b.distance_km !== null)
      .sort((a, b) => a.distance_km - b.distance_km)[0] ?? null

  res.json({
    ...branchResult,
    matched_areas,
    covering_branches,
    nearest_branch,
  })
}
