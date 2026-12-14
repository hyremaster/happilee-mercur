import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  MercurModules,
  StoreCommerceType,
  StoreFulfillmentMethod,
} from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { listSellerBranchIds } from "./branch-serviceability"

export type LocationDeliveryAreaInput = {
  area_sense_id: string
  area_name: string
  metadata?: Record<string, unknown> | null
}

/**
 * Sync the `store_delivery_area` rows belonging to a single branch
 * (`stock_location_id = locationId`) without touching any other branch's areas.
 *
 * - Rejects any `area_sense_id` already assigned to a different branch of this
 *   seller (since `store_delivery_area` enforces 1 branch per area).
 * - Claims existing unassigned (`stock_location_id = null`) rows matching an
 *   input `area_sense_id`.
 * - Soft-deletes rows previously assigned to `locationId` that are no longer
 *   selected.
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

  const deduped = new Map<string, LocationDeliveryAreaInput>()
  for (const a of areas) {
    const id = a.area_sense_id.trim()
    const name = a.area_name.trim()
    if (id && name) {
      deduped.set(id, { area_sense_id: id, area_name: name, metadata: a.metadata ?? null })
    }
  }

  const existingAll = await service.listStoreDeliveryAreas({ seller_id: sellerId })
  const existingByAreaId = new Map(existingAll.map((row) => [row.area_sense_id, row]))

  // Guard: an area owned by another branch cannot be silently stolen.
  for (const [areaSenseId, item] of deduped) {
    const existing = existingByAreaId.get(areaSenseId)
    if (existing?.stock_location_id && existing.stock_location_id !== locationId) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Delivery area "${item.area_name}" is already assigned to another location.`
      )
    }
  }

  // Remove areas previously assigned to this branch that are no longer selected.
  const toDelete = existingAll
    .filter((row) => row.stock_location_id === locationId && !deduped.has(row.area_sense_id))
    .map((row) => row.id)
  if (toDelete.length) {
    await service.deleteStoreDeliveryAreas(toDelete)
  }

  // Create missing areas and update/claim existing ones.
  const toCreate: Array<{
    seller_id: string
    area_sense_id: string
    area_name: string
    stock_location_id: string
    metadata: Record<string, unknown> | null
  }> = []

  for (const [areaSenseId, item] of deduped) {
    const existing = existingByAreaId.get(areaSenseId)
    if (existing) {
      const needsUpdate =
        existing.stock_location_id !== locationId ||
        existing.area_name !== item.area_name
      if (needsUpdate) {
        await service.updateStoreDeliveryAreas({
          id: existing.id,
          area_name: item.area_name,
          stock_location_id: locationId,
        })
      }
    } else {
      toCreate.push({
        seller_id: sellerId,
        area_sense_id: areaSenseId,
        area_name: item.area_name,
        stock_location_id: locationId,
        metadata: item.metadata ?? null,
      })
    }
  }

  if (toCreate.length) {
    await service.createStoreDeliveryAreas(toCreate)
  }

  return service.listStoreDeliveryAreas({
    seller_id: sellerId,
    stock_location_id: locationId,
  })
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
 * and legacy readers stay accurate even though commerce config now lives on
 * each location.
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
