import {
  deleteStockLocationsWorkflow,
  updateStockLocationsWorkflow,
} from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import {
  refetchStockLocation,
  validateSellerStockLocation,
} from "../../../../stock-locations/helpers"
import { assertStoreOwnership } from "../../../helpers"
import { vendorStoreLocationFields } from "../../../query-config"
import { VendorUpdateStoreLocationType } from "../../../validators"

// POST /vendor/store-onboarding/:id/locations/:location_id — update a centre.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateStoreLocationType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const locationId = req.params.location_id
  await assertStoreOwnership(req, sellerId)
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const {
    name,
    address,
    is_active,
    is_online_enabled,
    latitude,
    longitude,
    opening_hours,
    timezone,
    prep_minutes,
    location_kind,
    within12h_capacity,
  } = req.validatedBody

  const locationUpdate: { name?: string; address?: typeof address } = {}
  if (name !== undefined) {
    locationUpdate.name = name
  }
  if (address !== undefined) {
    locationUpdate.address = address
  }
  if (Object.keys(locationUpdate).length) {
    await updateStockLocationsWorkflow(req.scope).run({
      input: { selector: { id: locationId }, update: locationUpdate },
    })
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [detail] = await service.listStoreLocationDetails({
    stock_location_id: locationId,
  })

  if (detail) {
    await service.updateStoreLocationDetails({
      id: detail.id,
      ...(is_active !== undefined ? { is_active } : {}),
      ...(is_online_enabled !== undefined ? { is_online_enabled } : {}),
      ...(latitude !== undefined ? { latitude } : {}),
      ...(longitude !== undefined ? { longitude } : {}),
      ...(opening_hours !== undefined ? { opening_hours } : {}),
      ...(timezone !== undefined ? { timezone } : {}),
      ...(prep_minutes !== undefined ? { prep_minutes } : {}),
      ...(location_kind !== undefined ? { location_kind } : {}),
      ...(within12h_capacity !== undefined ? { within12h_capacity } : {}),
    })
  } else {
    await service.createStoreLocationDetails({
      stock_location_id: locationId,
      is_active: is_active ?? true,
      is_online_enabled: is_online_enabled ?? true,
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      opening_hours: opening_hours ?? null,
      timezone: timezone ?? "Asia/Kolkata",
      prep_minutes: prep_minutes ?? 45,
      location_kind: location_kind ?? "store",
      within12h_capacity: within12h_capacity ?? null,
    })
  }

  const stockLocation = await refetchStockLocation(
    req.scope,
    locationId,
    vendorStoreLocationFields
  )
  const [fresh] = await service.listStoreLocationDetails({
    stock_location_id: locationId,
  })

  res.json({
    location: {
      ...stockLocation,
      is_active: fresh?.is_active ?? true,
      is_online_enabled: fresh?.is_online_enabled ?? true,
      latitude: fresh?.latitude ?? null,
      longitude: fresh?.longitude ?? null,
      opening_hours: fresh?.opening_hours ?? null,
      timezone: fresh?.timezone ?? "Asia/Kolkata",
      prep_minutes: fresh?.prep_minutes ?? 45,
      location_kind: fresh?.location_kind ?? "store",
      within12h_capacity: fresh?.within12h_capacity ?? null,
    },
  })
}

// DELETE /vendor/store-onboarding/:id/locations/:location_id — remove a centre.
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const locationId = req.params.location_id
  await assertStoreOwnership(req, sellerId)
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  await deleteStockLocationsWorkflow(req.scope).run({
    input: { ids: [locationId] },
  })

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [detail] = await service.listStoreLocationDetails({
    stock_location_id: locationId,
  })
  if (detail) {
    await service.deleteStoreLocationDetails(detail.id)
  }

  res.json({ id: locationId, object: "store_location", deleted: true })
}
