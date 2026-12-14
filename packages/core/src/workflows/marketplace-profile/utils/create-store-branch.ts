import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  MercurModules,
  StoreCommerceType,
  StoreFulfillmentMethod,
} from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { createSellerStockLocationsWorkflow } from "../../stock-location"
import { syncStoreFulfillmentOptionsWorkflow } from "../workflows/sync-store-fulfillment-options"
import {
  LocationDeliveryAreaInput,
  refreshStoreProfileCommerceRollup,
  syncLocationDeliveryAreas,
} from "./location-delivery-areas"

export type StoreBranchAddress = {
  address_1: string
  address_2?: string | null
  company?: string | null
  city?: string | null
  country_code: string
  province?: string | null
  postal_code?: string | null
  phone?: string | null
}

export type CreateStoreBranchInput = {
  seller_id: string
  name: string
  address?: StoreBranchAddress | null
  is_active?: boolean
  latitude?: number | null
  longitude?: number | null
  commerce_type?: StoreCommerceType | null
  fulfillment_methods?: StoreFulfillmentMethod[] | null
  delivery_areas?: LocationDeliveryAreaInput[]
}

export type CreatedStoreBranch = {
  location_id: string
  is_active: boolean
  latitude: number | null
  longitude: number | null
  commerce_type: StoreCommerceType | null
  fulfillment_methods: StoreFulfillmentMethod[] | null
  delivery_areas: Array<{
    id: string
    area_sense_id: string
    area_name: string
    stock_location_id: string | null
  }>
}

/**
 * Create a store branch (fulfillment centre) the way store onboarding does:
 * a seller-scoped StockLocation, its StoreLocationDetail (active flag, map pin,
 * commerce type, fulfillment methods), any Area Sense delivery areas bound to
 * this branch, and the Medusa shipping/pickup setup for this location.
 *
 * Shared by the onboarding locations route and "create branch from external
 * location" so both produce identical branches.
 */
export async function createStoreBranch(
  container: MedusaContainer,
  input: CreateStoreBranchInput
): Promise<CreatedStoreBranch> {
  const { result } = await createSellerStockLocationsWorkflow(container).run({
    input: {
      locations: [{ name: input.name, address: input.address ?? undefined }],
      seller_id: input.seller_id,
    },
  })
  const locationId = result[0].id

  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [profile] = await service.listStoreProfiles({ seller_id: input.seller_id })

  const resolvedCommerceType =
    input.commerce_type !== undefined
      ? input.commerce_type
      : ((profile?.commerce_type as StoreCommerceType | null | undefined) ?? null)
  const resolvedFulfillmentMethods =
    input.fulfillment_methods !== undefined
      ? input.fulfillment_methods
      : ((profile?.fulfillment_methods as StoreFulfillmentMethod[] | null | undefined) ??
          null)

  const detail = await service.createStoreLocationDetails({
    stock_location_id: locationId,
    is_active: input.is_active ?? true,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    commerce_type: resolvedCommerceType,
    fulfillment_methods: resolvedFulfillmentMethods,
  })

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [seller],
  } = await query.graph({
    entity: "seller",
    fields: ["id", "currency_code", "address.country_code"],
    filters: { id: input.seller_id },
  })
  const sellerRow = seller as
    | {
        currency_code?: string | null
        address?: { country_code?: string | null } | null
      }
    | undefined

  await syncStoreFulfillmentOptionsWorkflow(container).run({
    input: {
      seller_id: input.seller_id,
      currency_code: sellerRow?.currency_code ?? "inr",
      country_code:
        input.address?.country_code ?? sellerRow?.address?.country_code ?? null,
      fulfillment_methods: resolvedFulfillmentMethods,
      location_ids: [locationId],
    },
  })

  const savedAreas =
    input.delivery_areas !== undefined
      ? await syncLocationDeliveryAreas(
          container,
          input.seller_id,
          locationId,
          input.delivery_areas
        )
      : []

  if (
    input.commerce_type !== undefined ||
    input.fulfillment_methods !== undefined
  ) {
    await refreshStoreProfileCommerceRollup(container, input.seller_id)
  }

  return {
    location_id: locationId,
    is_active: detail.is_active,
    latitude: detail.latitude ?? null,
    longitude: detail.longitude ?? null,
    commerce_type:
      ((detail as { commerce_type?: StoreCommerceType | null }).commerce_type ??
        null),
    fulfillment_methods:
      ((detail as { fulfillment_methods?: StoreFulfillmentMethod[] | null })
        .fulfillment_methods ?? null),
    delivery_areas: savedAreas.map((a) => ({
      id: a.id,
      area_sense_id: a.area_sense_id,
      area_name: a.area_name,
      stock_location_id: a.stock_location_id ?? null,
    })),
  }
}
