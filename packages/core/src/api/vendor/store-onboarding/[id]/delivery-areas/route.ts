import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { listSellerBranchIds } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import {
  buildNormalizedAreaFields,
  serializeDeliveryArea,
} from "../../../../../workflows/marketplace-profile/utils/location-delivery-areas"
import { assertStoreOwnership } from "../../helpers"
import { VendorCreateDeliveryAreaType } from "../../validators"

// GET /vendor/store-onboarding/:id/delivery-areas — list a store's native
// delivery areas.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const rows = await service.listStoreDeliveryAreas(
    { seller_id: sellerId },
    { order: { created_at: "ASC" } }
  )

  res.json({
    delivery_areas: rows.map((row) =>
      serializeDeliveryArea(row as unknown as Record<string, unknown>)
    ),
  })
}

// POST /vendor/store-onboarding/:id/delivery-areas — create a single native
// delivery area for this store (optionally bound to a branch).
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateDeliveryAreaType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)
  const body = req.validatedBody

  if (body.stock_location_id) {
    const branches = new Set(await listSellerBranchIds(req.scope, sellerId))
    if (!branches.has(body.stock_location_id)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This branch isn't part of this store."
      )
    }
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const normalized = buildNormalizedAreaFields(body)
  const created = await service.createStoreDeliveryAreas({
    seller_id: sellerId,
    stock_location_id: body.stock_location_id ?? null,
    ...normalized,
  } as never)

  res.status(201).json({
    delivery_area: serializeDeliveryArea(
      created as unknown as Record<string, unknown>
    ),
  })
}
