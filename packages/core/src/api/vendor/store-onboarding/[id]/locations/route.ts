import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { createStoreBranch } from "../../../../../workflows/marketplace-profile/utils/create-store-branch"
import {
  SerializedDeliveryArea,
  serializeDeliveryArea,
} from "../../../../../workflows/marketplace-profile/utils/location-delivery-areas"
import { serializeBranchPause } from "../../../../../workflows/marketplace-profile/utils/branch-pause"
import { copyBranchSetup } from "../../../../../workflows/marketplace-profile/utils/copy-branch-setup"
import { lookupIndianPincodeCentroid } from "../../../../../workflows/marketplace-profile/utils/pincode-centroids"
import {
  refetchStockLocation,
  validateSellerStockLocation,
} from "../../../stock-locations/helpers"
import { assertStoreOwnership } from "../../helpers"
import { vendorStoreLocationFields } from "../../query-config"
import { VendorCreateStoreLocationType } from "../../validators"

type LocationDetail = {
  stock_location_id: string
  is_active: boolean
  is_online_enabled?: boolean
  latitude: number | null
  longitude: number | null
  commerce_type?: string | null
  fulfillment_methods?: string[] | null
  opening_hours?: Record<string, unknown> | null
  timezone?: string
  prep_minutes?: number
  location_kind?: string
  within12h_capacity?: number | null
  orders_paused?: boolean | null
  orders_paused_until?: Date | string | null
}

// GET /vendor/store-onboarding/:id/locations — list the store's fulfillment centres.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const { data: links } = await query.graph({
    entity: "stock_location_seller",
    fields: [
      "stock_location_id",
      "stock_location.id",
      "stock_location.name",
      "stock_location.created_at",
      "stock_location.updated_at",
      "stock_location.address.*",
    ],
    filters: { seller_id: sellerId },
  })

  const locationIds = links
    .map((l) => l.stock_location_id)
    .filter((id): id is string => !!id)

  const [details, deliveryAreas, profiles] = await Promise.all([
    locationIds.length
      ? (service.listStoreLocationDetails({
          stock_location_id: locationIds,
        }) as Promise<LocationDetail[]>)
      : Promise.resolve([] as LocationDetail[]),
    service.listStoreDeliveryAreas({ seller_id: sellerId }),
    service.listStoreProfiles({ seller_id: sellerId }),
  ])
  const profile = profiles[0]
  const detailByLocation = new Map(details.map((d) => [d.stock_location_id, d]))
  const areasByLocation = new Map<string, SerializedDeliveryArea[]>()
  for (const area of deliveryAreas) {
    if (!area.stock_location_id) continue
    const list = areasByLocation.get(area.stock_location_id) ?? []
    list.push(serializeDeliveryArea(area as unknown as Record<string, unknown>))
    areasByLocation.set(area.stock_location_id, list)
  }

  const locations = links.map((l) => {
    const detail = detailByLocation.get(l.stock_location_id)
    return {
      ...l.stock_location,
      is_active: detail?.is_active ?? true,
      is_online_enabled: detail?.is_online_enabled ?? true,
      ...serializeBranchPause(detail),
      latitude: detail?.latitude ?? null,
      longitude: detail?.longitude ?? null,
      commerce_type:
        detail?.commerce_type ?? (profile?.commerce_type as string | null) ?? null,
      fulfillment_methods:
        detail?.fulfillment_methods ??
        (profile?.fulfillment_methods as string[] | null) ??
        null,
      delivery_areas: areasByLocation.get(l.stock_location_id) ?? [],
      opening_hours: detail?.opening_hours ?? null,
      timezone: detail?.timezone ?? "Asia/Kolkata",
      prep_minutes: detail?.prep_minutes ?? 45,
      location_kind: detail?.location_kind ?? "store",
      within12h_capacity: detail?.within12h_capacity ?? null,
    }
  })

  res.json({ locations, count: locations.length })
}

// POST /vendor/store-onboarding/:id/locations — add a fulfillment centre.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateStoreLocationType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)

  const {
    name,
    address,
    is_active,
    latitude,
    longitude,
    commerce_type,
    fulfillment_methods,
    delivery_areas,
    copy_from_location_id,
  } = req.validatedBody

  if (copy_from_location_id) {
    await validateSellerStockLocation(req.scope, sellerId, copy_from_location_id)
  }

  // No pin given: start from the pincode's centre so distance-based areas,
  // fees and routing work; the vendor drags it to the exact spot later.
  const hasPin = typeof latitude === "number" && typeof longitude === "number"
  const centroid = hasPin ? null : lookupIndianPincodeCentroid(address?.postal_code)

  // Same branch setup as "create branch from external location".
  const branch = await createStoreBranch(req.scope, {
    seller_id: sellerId,
    name,
    address,
    is_active,
    latitude: hasPin ? latitude : centroid?.latitude ?? latitude,
    longitude: hasPin ? longitude : centroid?.longitude ?? longitude,
    commerce_type,
    fulfillment_methods,
    delivery_areas,
  })
  const locationId = branch.location_id

  if (copy_from_location_id) {
    await copyBranchSetup(req.scope, copy_from_location_id, locationId)
  }

  const stockLocation = await refetchStockLocation(
    req.scope,
    locationId,
    vendorStoreLocationFields
  )

  res.status(201).json({
    location: {
      ...stockLocation,
      is_active: branch.is_active,
      latitude: branch.latitude,
      longitude: branch.longitude,
      commerce_type: branch.commerce_type,
      fulfillment_methods: branch.fulfillment_methods,
      delivery_areas: branch.delivery_areas,
    },
  })
}
