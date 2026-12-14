import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  GeoJsonPolygon,
  MercurModules,
  StoreCommerceType,
  StoreDeliveryAreaType,
  StoreFulfillmentMethod,
} from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { listSellerBranchIds } from "./branch-serviceability"
import {
  normalizeGeoJsonPolygon,
  normalizePostalCodeList,
} from "./delivery-area-matcher"

export type LocationDeliveryAreaInput = {
  id?: string
  area_name: string
  area_type: StoreDeliveryAreaType | "radius" | "polygon" | "pincodes" | "all"
  is_active?: boolean
  center_lat?: number | null
  center_lng?: number | null
  radius_km?: number | null
  polygon?: GeoJsonPolygon | null
  postal_codes?: string[] | null
  metadata?: Record<string, unknown> | null
}

export type SerializedDeliveryArea = {
  id: string
  area_name: string
  area_type: string | null
  is_active: boolean
  center_lat: number | null
  center_lng: number | null
  radius_km: number | null
  polygon: GeoJsonPolygon | null
  postal_codes: string[] | null
  stock_location_id: string | null
}

export function serializeDeliveryArea(row: Record<string, unknown>): SerializedDeliveryArea {
  return {
    id: String(row.id),
    area_name: String(row.area_name ?? ""),
    area_type: (row.area_type as string | null) ?? null,
    is_active: row.is_active !== false,
    center_lat: typeof row.center_lat === "number" ? row.center_lat : null,
    center_lng: typeof row.center_lng === "number" ? row.center_lng : null,
    radius_km: typeof row.radius_km === "number" ? row.radius_km : null,
    polygon: (row.polygon as GeoJsonPolygon | null) ?? null,
    postal_codes: Array.isArray(row.postal_codes)
      ? (row.postal_codes as string[])
      : null,
    stock_location_id: (row.stock_location_id as string | null) ?? null,
  }
}

/** Normalize geometry/postal fields cleanly based on `area_type`. */
export function buildNormalizedAreaFields(input: LocationDeliveryAreaInput) {
  const areaType = input.area_type as StoreDeliveryAreaType
  const base = {
    area_name: input.area_name.trim(),
    area_type: areaType,
    is_active: input.is_active ?? true,
    center_lat: null as number | null,
    center_lng: null as number | null,
    radius_km: null as number | null,
    polygon: null as GeoJsonPolygon | null,
    postal_codes: null as string[] | null,
    metadata: input.metadata ?? null,
  }

  if (areaType === StoreDeliveryAreaType.RADIUS) {
    base.center_lat = input.center_lat ?? null
    base.center_lng = input.center_lng ?? null
    base.radius_km = input.radius_km ?? null
  } else if (areaType === StoreDeliveryAreaType.POLYGON) {
    base.polygon = input.polygon ? normalizeGeoJsonPolygon(input.polygon) : null
  } else if (areaType === StoreDeliveryAreaType.PINCODES) {
    base.postal_codes = input.postal_codes
      ? normalizePostalCodeList(input.postal_codes)
      : []
  }

  return base
}

/**
 * Sync the native `store_delivery_area` rows belonging to a single branch
 * (`stock_location_id = locationId`) without touching any other branch's areas.
 *
 * - Rows with an existing `id` owned by this branch are updated in place.
 * - Rows with an `id` belonging to a DIFFERENT branch are rejected.
 * - Rows without an `id` (or with an unrecognized temporary client id) are
 *   created bound to `locationId`.
 * - Rows previously assigned to `locationId` whose `id` is no longer in `areas`
 *   are soft-deleted.
 */
export async function syncLocationDeliveryAreas(
  container: MedusaContainer,
  sellerId: string,
  locationId: string,
  areas: LocationDeliveryAreaInput[]
) {
  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const existingAll = await service.listStoreDeliveryAreas({ seller_id: sellerId })
  const existingById = new Map(existingAll.map((row) => [row.id, row]))

  const keptIds = new Set<string>()
  const toCreate: Array<
    ReturnType<typeof buildNormalizedAreaFields> & {
      seller_id: string
      stock_location_id: string
    }
  > = []

  for (const item of areas) {
    if (!item.area_name?.trim()) continue
    const normalized = buildNormalizedAreaFields(item)
    const existing = item.id ? existingById.get(item.id) : undefined

    if (existing) {
      if (existing.stock_location_id && existing.stock_location_id !== locationId) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Delivery area "${normalized.area_name}" belongs to another location.`
        )
      }
      keptIds.add(existing.id)
      await service.updateStoreDeliveryAreas({
        id: existing.id,
        ...normalized,
        stock_location_id: locationId,
      })
    } else {
      toCreate.push({
        seller_id: sellerId,
        stock_location_id: locationId,
        ...normalized,
      })
    }
  }

  const toDelete = existingAll
    .filter((row) => row.stock_location_id === locationId && !keptIds.has(row.id))
    .map((row) => row.id)

  if (toDelete.length) {
    await service.deleteStoreDeliveryAreas(toDelete)
  }

  if (toCreate.length) {
    await service.createStoreDeliveryAreas(toCreate as never)
  }

  const fresh = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
    stock_location_id: locationId,
  })
  return fresh.map((row) => serializeDeliveryArea(row as unknown as Record<string, unknown>))
}

/** Remove all `store_delivery_area` rows linked to a deleted branch. */
export async function deleteLocationDeliveryAreas(
  container: MedusaContainer,
  sellerId: string,
  locationId: string
): Promise<void> {
  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const linked = await service.listStoreDeliveryAreas({
    seller_id: sellerId,
    stock_location_id: locationId,
  })
  if (linked.length) {
    await service.deleteStoreDeliveryAreas(linked.map((row) => row.id))
  }
}

/**
 * Keep `store_profile.commerce_type` and `store_profile.fulfillment_methods`
 * rolled up from the seller's active locations so store-list columns, filters,
 * and legacy readers stay accurate.
 */
export async function refreshStoreProfileCommerceRollup(
  container: MedusaContainer,
  sellerId: string
): Promise<void> {
  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [profile] = await service.listStoreProfiles({ seller_id: sellerId })
  if (!profile) {
    return
  }

  const branchIds = await listSellerBranchIds(container, sellerId)
  if (!branchIds.length) {
    return
  }

  const details = await service.listStoreLocationDetails({
    stock_location_id: branchIds,
  })

  const commerceTypes = new Set<StoreCommerceType>()
  const methods = new Set<StoreFulfillmentMethod>()
  for (const detail of details) {
    const ct = (detail as { commerce_type?: StoreCommerceType | null }).commerce_type
    if (ct) {
      commerceTypes.add(ct)
    }
    const fms = (detail as { fulfillment_methods?: StoreFulfillmentMethod[] | null })
      .fulfillment_methods
    if (Array.isArray(fms)) {
      for (const m of fms) {
        methods.add(m)
      }
    }
  }

  const patch: Record<string, unknown> = {}
  if (commerceTypes.size > 0) {
    const nextCommerceType = commerceTypes.has(StoreCommerceType.LOCAL_DELIVERY)
      ? StoreCommerceType.LOCAL_DELIVERY
      : StoreCommerceType.ECOMMERCE_SHIPPING
    if (nextCommerceType !== profile.commerce_type) {
      patch.commerce_type = nextCommerceType
    }
  }
  if (methods.size > 0) {
    const nextMethods = [...methods]
    const prevMethods = Array.isArray(profile.fulfillment_methods)
      ? (profile.fulfillment_methods as string[])
      : []
    const changed =
      nextMethods.length !== prevMethods.length ||
      nextMethods.some((m) => !prevMethods.includes(m))
    if (changed) {
      patch.fulfillment_methods = nextMethods
    }
  }

  if (Object.keys(patch).length > 0) {
    await service.updateStoreProfiles({ id: profile.id, ...patch })
  }
}
