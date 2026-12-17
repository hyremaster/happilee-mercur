import {
  deleteStockLocationsWorkflow,
  updateStockLocationsWorkflow,
} from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import {
  deleteLocationDeliveryAreas,
  refreshStoreProfileCommerceRollup,
  serializeDeliveryArea,
  syncLocationDeliveryAreas,
} from "../../../../../../workflows/marketplace-profile/utils/location-delivery-areas"
import { serializeBranchPause } from "../../../../../../workflows/marketplace-profile/utils/branch-pause"
import { syncStoreFulfillmentOptionsWorkflow } from "../../../../../../workflows/marketplace-profile/workflows/sync-store-fulfillment-options"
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
    commerce_type,
    fulfillment_methods,
    delivery_areas,
    opening_hours,
    timezone,
    prep_minutes,
    location_kind,
    within12h_capacity,
    orders_paused,
    orders_paused_until,
  } = req.validatedBody
  const pauseUpdate =
    orders_paused === undefined
      ? {}
      : {
          orders_paused,
          orders_paused_until:
            orders_paused && orders_paused_until ? new Date(orders_paused_until) : null,
        }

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
      ...(commerce_type !== undefined ? { commerce_type } : {}),
      ...(fulfillment_methods !== undefined ? { fulfillment_methods } : {}),
      ...(opening_hours !== undefined ? { opening_hours } : {}),
      ...(timezone !== undefined ? { timezone } : {}),
      ...(prep_minutes !== undefined ? { prep_minutes } : {}),
      ...(location_kind !== undefined ? { location_kind } : {}),
      ...(within12h_capacity !== undefined ? { within12h_capacity } : {}),
      ...pauseUpdate,
    })
  } else {
    await service.createStoreLocationDetails({
      stock_location_id: locationId,
      is_active: is_active ?? true,
      is_online_enabled: is_online_enabled ?? true,
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      commerce_type: commerce_type ?? null,
      fulfillment_methods: fulfillment_methods ?? null,
      opening_hours: opening_hours ?? null,
      timezone: timezone ?? "Asia/Kolkata",
      prep_minutes: prep_minutes ?? 45,
      location_kind: location_kind ?? "store",
      within12h_capacity: within12h_capacity ?? null,
      ...pauseUpdate,
    })
  }

  if (fulfillment_methods !== undefined) {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {
      data: [seller],
    } = await query.graph({
      entity: "seller",
      fields: ["id", "currency_code", "address.country_code"],
      filters: { id: sellerId },
    })
    const sellerRow = seller as
      | {
          currency_code?: string | null
          address?: { country_code?: string | null } | null
        }
      | undefined

    await syncStoreFulfillmentOptionsWorkflow(req.scope).run({
      input: {
        seller_id: sellerId,
        currency_code: sellerRow?.currency_code ?? "inr",
        country_code:
          address?.country_code ?? sellerRow?.address?.country_code ?? null,
        fulfillment_methods,
        location_ids: [locationId],
      },
    })
  }

  if (delivery_areas !== undefined) {
    await syncLocationDeliveryAreas(
      req.scope,
      sellerId,
      locationId,
      delivery_areas
    )
  }

  if (commerce_type !== undefined || fulfillment_methods !== undefined) {
    await refreshStoreProfileCommerceRollup(req.scope, sellerId)
  }

  const [stockLocation, freshDetails, linkedAreas, profiles] = await Promise.all([
    refetchStockLocation(req.scope, locationId, vendorStoreLocationFields),
    service.listStoreLocationDetails({ stock_location_id: locationId }),
    service.listStoreDeliveryAreas({
      seller_id: sellerId,
      stock_location_id: locationId,
    }),
    service.listStoreProfiles({ seller_id: sellerId }),
  ])
  const fresh = freshDetails[0] as
    | (typeof freshDetails[number] & {
        commerce_type?: string | null
        fulfillment_methods?: string[] | null
      })
    | undefined
  const profile = profiles[0]

  res.json({
    location: {
      ...stockLocation,
      is_active: fresh?.is_active ?? true,
      is_online_enabled: fresh?.is_online_enabled ?? true,
      ...serializeBranchPause(fresh),
      latitude: fresh?.latitude ?? null,
      longitude: fresh?.longitude ?? null,
      commerce_type:
        fresh?.commerce_type ?? (profile?.commerce_type as string | null) ?? null,
      fulfillment_methods:
        fresh?.fulfillment_methods ??
        (profile?.fulfillment_methods as string[] | null) ??
        null,
      delivery_areas: linkedAreas.map((a) =>
        serializeDeliveryArea(a as unknown as Record<string, unknown>)
      ),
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

  await deleteLocationDeliveryAreas(req.scope, sellerId, locationId)
  await refreshStoreProfileCommerceRollup(req.scope, sellerId)

  res.json({ id: locationId, object: "store_location", deleted: true })
}
