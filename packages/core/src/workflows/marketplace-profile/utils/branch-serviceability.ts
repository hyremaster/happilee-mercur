import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import {
  AreaSenseLocationInput,
  checkAreaSenseLocation,
} from "../../../api/vendor/store-onboarding/area-sense/client"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"

export const NOT_DELIVERABLE_MESSAGE = "Delivery is not available to this pincode."

export type CustomerLocation = {
  postal_code?: string
  latitude?: number
  longitude?: number
}

export type BranchServiceability =
  | { deliverable: true; location_id: string | null }
  | { deliverable: false; location_id: null; reason: string }

type Coords = { latitude: number; longitude: number }

/** Great-circle distance in km. */
const distanceKm = (a: Coords, b: Coords): number => {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(b.latitude - a.latitude)
  const dLng = rad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** The stock locations (branches) that belong to a seller. */
export async function listSellerBranchIds(
  container: MedusaContainer,
  sellerId: string
): Promise<string[]> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "stock_location_seller",
    fields: ["stock_location_id"],
    filters: { seller_id: sellerId },
  })
  return (data as { stock_location_id: string }[]).map((row) => row.stock_location_id)
}

/**
 * The branch that delivers to a customer's pincode (and coordinates, when the
 * storefront has them). Each of the seller's Area Sense delivery areas can
 * name the branch that serves it; the areas covering the location decide.
 *
 * - No area covers it: not deliverable.
 * - Areas of several branches cover it: the nearest branch to the given
 *   coordinates, or the first area's branch when there are none.
 * - Only areas without a branch cover it: deliverable, with no branch (stock
 *   is then counted across the store).
 *
 * Area Sense not configured in this environment: deliverable with no branch,
 * the same rule as the cart's delivery check.
 */
export async function findServingBranch(
  container: MedusaContainer,
  sellerId: string,
  location: CustomerLocation
): Promise<BranchServiceability> {
  if (!process.env.AREASENSE_API_URL) {
    return { deliverable: true, location_id: null }
  }

  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const areas = await service.listStoreDeliveryAreas(
    { seller_id: sellerId },
    { order: { created_at: "ASC" } }
  )
  if (!areas.length) {
    return { deliverable: false, location_id: null, reason: NOT_DELIVERABLE_MESSAGE }
  }

  const [profile] = await service.listStoreProfiles({ seller_id: sellerId })
  const hasCoords = location.latitude !== undefined && location.longitude !== undefined
  const inputs: AreaSenseLocationInput[] = areas.map((area) => ({
    area_id: area.area_sense_id,
    ...(hasCoords ? { latitude: location.latitude, longitude: location.longitude } : {}),
    ...(location.postal_code ? { zipcode: location.postal_code } : {}),
  }))
  const results = await checkAreaSenseLocation(inputs, {
    apiKey: profile?.happilee_api_key ?? null,
  })

  const covering = new Set(results.filter((r) => r.is_deliverable).map((r) => String(r.area_id)))
  const matched = areas.filter((area) => covering.has(area.area_sense_id))
  if (!matched.length) {
    return { deliverable: false, location_id: null, reason: NOT_DELIVERABLE_MESSAGE }
  }

  const branches = [
    ...new Set(matched.map((area) => area.stock_location_id).filter((id): id is string => !!id)),
  ]
  if (branches.length <= 1 || !hasCoords) {
    return { deliverable: true, location_id: branches[0] ?? null }
  }

  const details = await service.listStoreLocationDetails({ stock_location_id: branches })
  const coordsOf = new Map(
    details
      .filter((d) => typeof d.latitude === "number" && typeof d.longitude === "number")
      .map((d) => [d.stock_location_id, { latitude: d.latitude as number, longitude: d.longitude as number }])
  )
  const customer = { latitude: location.latitude as number, longitude: location.longitude as number }
  const distance = (branchId: string) => {
    const coords = coordsOf.get(branchId)
    return coords ? distanceKm(customer, coords) : Infinity
  }
  // Stable: ties and branches without coordinates keep the area order.
  const nearest = [...branches].sort((a, b) => {
    const da = distance(a)
    const db = distance(b)
    return da === db ? 0 : da < db ? -1 : 1
  })[0]
  return { deliverable: true, location_id: nearest }
}
