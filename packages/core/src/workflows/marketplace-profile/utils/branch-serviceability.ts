import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import {
  AreaSenseLocationInput,
  checkAreaSenseLocation,
} from "../../../api/vendor/store-onboarding/area-sense/client"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { resolveCustomerCoordinates } from "./pincode-centroids"

export const NOT_DELIVERABLE_MESSAGE = "Delivery is not available to this pincode."

export type CustomerLocation = {
  postal_code?: string
  latitude?: number
  longitude?: number
}

export type BranchServiceability =
  | { deliverable: true; location_id: string | null; location_name: string | null }
  | { deliverable: false; location_id: null; location_name: null; reason: string }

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

export type ServingBranches =
  | { deliverable: true; branches: string[] }
  | { deliverable: false; branches: []; reason: string }

/**
 * Every branch whose delivery areas cover a customer's pincode (and
 * coordinates, when the storefront has them), nearest first when there are
 * coordinates, otherwise in the order the areas were added. Areas without a
 * branch count for deliverability but add no branch.
 *
 * - No area covers it: not deliverable.
 * - Only areas without a branch cover it: deliverable, no branches (stock is
 *   then counted across the store, and any branch may fulfil).
 *
 * Area Sense not configured in this environment: deliverable with no branch,
 * the same rule as the cart's delivery check.
 */
export async function findServingBranches(
  container: MedusaContainer,
  sellerId: string,
  location: CustomerLocation,
  options: {
    /**
     * Only branches matter to the caller: when no area names a branch, answer
     * "deliverable, no branches" without asking Area Sense.
     */
    branchesOnly?: boolean
  } = {}
): Promise<ServingBranches> {
  if (!process.env.AREASENSE_API_URL) {
    return { deliverable: true, branches: [] }
  }

  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const areas = await service.listStoreDeliveryAreas(
    { seller_id: sellerId },
    { order: { created_at: "ASC" } }
  )
  if (options.branchesOnly && !areas.some((area) => !!area.stock_location_id)) {
    return { deliverable: true, branches: [] }
  }
  if (!areas.length) {
    return { deliverable: false, branches: [], reason: NOT_DELIVERABLE_MESSAGE }
  }

  const [profile] = await service.listStoreProfiles({ seller_id: sellerId })
  const resolved = resolveCustomerCoordinates(location)
  const hasCoords = resolved.latitude !== undefined && resolved.longitude !== undefined
  const inputs: AreaSenseLocationInput[] = areas.map((area) => ({
    area_id: area.area_sense_id,
    ...(hasCoords ? { latitude: resolved.latitude, longitude: resolved.longitude } : {}),
    ...(location.postal_code ? { zipcode: location.postal_code } : {}),
  }))
  const results = await checkAreaSenseLocation(inputs, {
    apiKey: profile?.happilee_api_key ?? null,
  })

  const covering = new Set(results.filter((r) => r.is_deliverable).map((r) => String(r.area_id)))
  const matched = areas.filter((area) => covering.has(area.area_sense_id))
  if (!matched.length) {
    return { deliverable: false, branches: [], reason: NOT_DELIVERABLE_MESSAGE }
  }

  const branches = [
    ...new Set(matched.map((area) => area.stock_location_id).filter((id): id is string => !!id)),
  ]
  if (branches.length <= 1 || !hasCoords) {
    return { deliverable: true, branches }
  }

  const details = await service.listStoreLocationDetails({ stock_location_id: branches })
  const coordsOf = new Map(
    details
      .filter((d) => typeof d.latitude === "number" && typeof d.longitude === "number")
      .map((d) => [d.stock_location_id, { latitude: d.latitude as number, longitude: d.longitude as number }])
  )
  const customer = { latitude: resolved.latitude as number, longitude: resolved.longitude as number }
  const distance = (branchId: string) => {
    const coords = coordsOf.get(branchId)
    return coords ? distanceKm(customer, coords) : Infinity
  }
  // Stable: ties and branches without coordinates keep the area order.
  const ordered = [...branches].sort((a, b) => {
    const da = distance(a)
    const db = distance(b)
    return da === db ? 0 : da < db ? -1 : 1
  })
  return { deliverable: true, branches: ordered }
}

/**
 * The single branch that serves a pincode: the nearest serving branch (see
 * `findServingBranches`), or null when only unassigned areas cover it.
 */
export async function findServingBranch(
  container: MedusaContainer,
  sellerId: string,
  location: CustomerLocation
): Promise<BranchServiceability> {
  const serving = await findServingBranches(container, sellerId, location)
  if (!serving.deliverable) {
    return { deliverable: false, location_id: null, location_name: null, reason: serving.reason }
  }
  const locationId = serving.branches[0] ?? null
  let locationName: string | null = null
  if (locationId) {
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "stock_location",
      fields: ["id", "name"],
      filters: { id: locationId },
    })
    locationName = (data as { name?: string | null }[])[0]?.name ?? null
  }
  return { deliverable: true, location_id: locationId, location_name: locationName }
}

/** The customer location on a cart's shipping address, if it has one. */
export function cartCustomerLocation(address?: {
  postal_code?: string | null
  metadata?: Record<string, unknown> | null
} | null): CustomerLocation | null {
  const num = (v: unknown) => {
    const n = typeof v === "string" ? Number(v) : v
    return typeof n === "number" && Number.isFinite(n) ? n : undefined
  }
  const latitude = num(address?.metadata?.latitude)
  const longitude = num(address?.metadata?.longitude)
  const postal_code = address?.postal_code?.trim() || undefined
  const hasCoords = latitude !== undefined && longitude !== undefined
  if (!postal_code && !hasCoords) {
    return null
  }
  return { postal_code, ...(hasCoords ? { latitude, longitude } : {}) }
}
