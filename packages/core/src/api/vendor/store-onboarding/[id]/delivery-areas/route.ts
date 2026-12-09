import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { MedusaError } from "@medusajs/framework/utils"

import { listSellerBranchIds } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { VendorSaveDeliveryAreasType } from "../../validators"
import { assertStoreOwnership } from "../../helpers"

// GET /vendor/store-onboarding/:id/delivery-areas — list a store's saved
// Area Sense delivery areas.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const delivery_areas = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
  })

  res.json({ delivery_areas })
}

// POST /vendor/store-onboarding/:id/delivery-areas — replace a store's saved
// delivery areas with the provided selection (full replace).
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSaveDeliveryAreasType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)
  const { areas } = req.validatedBody

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const chosen = areas
    .map((a) => a.stock_location_id)
    .filter((id): id is string => !!id)
  if (chosen.length) {
    const branches = new Set(await listSellerBranchIds(req.scope, sellerId))
    if (chosen.some((id) => !branches.has(id))) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "This branch isn't part of this store.")
    }
  }

  const existing = await service.listStoreDeliveryAreas({ seller_id: sellerId })
  // An area saved again without a branch keeps the one it had.
  const branchOf = new Map(existing.map((e) => [e.area_sense_id, e.stock_location_id ?? null]))
  if (existing.length) {
    await service.deleteStoreDeliveryAreas(existing.map((e) => e.id))
  }

  const delivery_areas = areas.length
    ? await service.createStoreDeliveryAreas(
        areas.map((a) => ({
          ...a,
          seller_id: sellerId,
          stock_location_id:
            a.stock_location_id !== undefined ? a.stock_location_id : branchOf.get(a.area_sense_id) ?? null,
        }))
      )
    : []

  res.json({ delivery_areas })
}
