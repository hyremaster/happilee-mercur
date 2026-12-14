import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import { listSellerBranchIds } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { assertStoreOwnership } from "../../../helpers"
import { VendorUpdateDeliveryAreaType } from "../../../validators"

// POST /vendor/store-onboarding/:id/delivery-areas/:area_sense_id — set (or
// clear) the branch that delivers to this area. When `area_name` is included
// and the area isn't saved on this store yet, creates it (upsert).
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateDeliveryAreaType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const areaSenseId = req.params.area_sense_id
  await assertStoreOwnership(req, sellerId)
  const { stock_location_id, area_name, metadata } = req.validatedBody

  if (stock_location_id && !(await listSellerBranchIds(req.scope, sellerId)).includes(stock_location_id)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This branch isn't part of this store.")
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [existing] = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
    area_sense_id: areaSenseId,
  })
  if (!existing) {
    if (!area_name) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Delivery area not found for this store.")
    }
    const delivery_area = await service.createStoreDeliveryAreas({
      seller_id: sellerId,
      area_sense_id: areaSenseId,
      area_name: area_name.trim(),
      stock_location_id: stock_location_id ?? null,
      metadata: metadata ?? null,
    })
    res.status(201).json({ delivery_area })
    return
  }

  const delivery_area = await service.updateStoreDeliveryAreas({
    id: existing.id,
    ...(stock_location_id !== undefined ? { stock_location_id: stock_location_id ?? null } : {}),
    ...(area_name !== undefined ? { area_name: area_name.trim() } : {}),
    ...(metadata !== undefined ? { metadata } : {}),
  })

  res.json({ delivery_area })
}

// DELETE /vendor/store-onboarding/:id/delivery-areas/:area_sense_id — remove one
// saved delivery area from a store.
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const areaSenseId = req.params.area_sense_id
  await assertStoreOwnership(req, sellerId)

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const [existing] = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
    area_sense_id: areaSenseId,
  })

  if (!existing) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Delivery area not found for this store."
    )
  }

  await service.deleteStoreDeliveryAreas(existing.id)

  res.json({ id: areaSenseId, object: "delivery_area", deleted: true })
}
