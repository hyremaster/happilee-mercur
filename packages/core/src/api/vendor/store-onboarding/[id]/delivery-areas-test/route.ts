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

  res.json({
    ...branchResult,
    matched_areas,
  })
}
