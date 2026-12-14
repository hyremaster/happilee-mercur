import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, StoreDeliveryAreaType } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import { listSellerBranchIds } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import {
  normalizeGeoJsonPolygon,
  normalizePostalCodeList,
} from "../../../../../../workflows/marketplace-profile/utils/delivery-area-matcher"
import { serializeDeliveryArea } from "../../../../../../workflows/marketplace-profile/utils/location-delivery-areas"
import { assertStoreOwnership } from "../../../helpers"
import { VendorUpdateDeliveryAreaType } from "../../../validators"

async function findSellerArea(
  service: MarketplaceProfileModuleService,
  sellerId: string,
  areaIdOrLegacyKey: string
) {
  const [byId] = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
    id: areaIdOrLegacyKey,
  })
  if (byId) return byId

  const [byLegacy] = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
    area_sense_id: areaIdOrLegacyKey,
  })
  return byLegacy ?? null
}

// POST /vendor/store-onboarding/:id/delivery-areas/:area_sense_id — update a
// native delivery area (name, type, geometry, active toggle, or branch).
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateDeliveryAreaType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const areaKey = req.params.area_sense_id
  await assertStoreOwnership(req, sellerId)
  const body = req.validatedBody

  if (
    body.stock_location_id &&
    !(await listSellerBranchIds(req.scope, sellerId)).includes(
      body.stock_location_id
    )
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This branch isn't part of this store."
    )
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const existing = await findSellerArea(service, sellerId, areaKey)
  if (!existing) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Delivery area not found for this store."
    )
  }

  const nextType = (body.area_type ??
    (existing as unknown as { area_type?: string | null }).area_type) as
    | StoreDeliveryAreaType
    | undefined

  const patch: Record<string, unknown> = { id: existing.id }
  if (body.area_name !== undefined) patch.area_name = body.area_name.trim()
  if (body.area_type !== undefined) patch.area_type = body.area_type
  if (body.is_active !== undefined) patch.is_active = body.is_active
  if (body.stock_location_id !== undefined) {
    patch.stock_location_id = body.stock_location_id ?? null
  }
  if (body.metadata !== undefined) patch.metadata = body.metadata

  if (body.area_type !== undefined) {
    // Switching area_type resets stale geometry columns from the old type.
    if (nextType === StoreDeliveryAreaType.RADIUS) {
      patch.center_lat = body.center_lat ?? null
      patch.center_lng = body.center_lng ?? null
      patch.radius_km = body.radius_km ?? null
      patch.polygon = null
      patch.postal_codes = null
    } else if (nextType === StoreDeliveryAreaType.POLYGON) {
      patch.polygon = body.polygon ? normalizeGeoJsonPolygon(body.polygon) : null
      patch.center_lat = null
      patch.center_lng = null
      patch.radius_km = null
      patch.postal_codes = null
    } else if (nextType === StoreDeliveryAreaType.PINCODES) {
      patch.postal_codes = body.postal_codes
        ? normalizePostalCodeList(body.postal_codes)
        : []
      patch.center_lat = null
      patch.center_lng = null
      patch.radius_km = null
      patch.polygon = null
    } else if (nextType === StoreDeliveryAreaType.ALL) {
      patch.center_lat = null
      patch.center_lng = null
      patch.radius_km = null
      patch.polygon = null
      patch.postal_codes = null
    }
  } else {
    if (body.center_lat !== undefined) patch.center_lat = body.center_lat
    if (body.center_lng !== undefined) patch.center_lng = body.center_lng
    if (body.radius_km !== undefined) patch.radius_km = body.radius_km
    if (body.polygon !== undefined) {
      patch.polygon = body.polygon ? normalizeGeoJsonPolygon(body.polygon) : null
    }
    if (body.postal_codes !== undefined) {
      patch.postal_codes = body.postal_codes
        ? normalizePostalCodeList(body.postal_codes)
        : null
    }
  }

  const updated = await service.updateStoreDeliveryAreas(patch as never)

  res.json({
    delivery_area: serializeDeliveryArea(
      updated as unknown as Record<string, unknown>
    ),
  })
}

// DELETE /vendor/store-onboarding/:id/delivery-areas/:area_sense_id — remove one
// delivery area from a store.
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const areaKey = req.params.area_sense_id
  await assertStoreOwnership(req, sellerId)

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const existing = await findSellerArea(service, sellerId, areaKey)
  if (!existing) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Delivery area not found for this store."
    )
  }

  await service.deleteStoreDeliveryAreas(existing.id)

  res.json({ id: existing.id, object: "delivery_area", deleted: true })
}
