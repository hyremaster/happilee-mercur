import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { isBranchPaused } from "./branch-pause"
import {
  evaluateDeliveryAreas,
  haversineDistanceKm,
  NativeDeliveryAreaRow,
} from "./delivery-area-matcher"
import { listIndianPincodeCentroids, lookupIndianPincodeCentroid } from "./pincode-centroids"

/** Why a branch that covers an address isn't the one an order goes to. */
export type BranchSkipReason = "paused" | "online_off" | "inactive"

export type BranchRoutingState = {
  id: string
  name: string
  latitude: number | null
  longitude: number | null
  skipped: BranchSkipReason | null
}

/** The seller's branches with what routing needs: name, pin and whether they take orders. */
export async function listBranchRoutingStates(
  container: MedusaContainer,
  sellerId: string,
  now: Date = new Date()
): Promise<BranchRoutingState[]> {
  const { data: links } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "stock_location_seller",
    fields: ["stock_location_id", "stock_location.id", "stock_location.name"],
    filters: { seller_id: sellerId },
  })
  const ids = (links as { stock_location_id: string }[]).map((l) => l.stock_location_id)
  const details = ids.length
    ? await container
        .resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
        .listStoreLocationDetails({ stock_location_id: ids }, { take: null })
    : []
  const detailOf = new Map(details.map((d) => [d.stock_location_id, d]))

  return (links as { stock_location_id: string; stock_location?: { name?: string | null } | null }[]).map(
    (l) => {
      const d = detailOf.get(l.stock_location_id)
      const skipped: BranchSkipReason | null =
        d?.is_active === false
          ? "inactive"
          : d?.is_online_enabled === false
            ? "online_off"
            : isBranchPaused(d, now)
              ? "paused"
              : null
      return {
        id: l.stock_location_id,
        name: l.stock_location?.name ?? "",
        latitude: typeof d?.latitude === "number" ? d.latitude : null,
        longitude: typeof d?.longitude === "number" ? d.longitude : null,
        skipped,
      }
    }
  )
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Distance from a branch's pin to a point, rounded to 0.1 km; null without a pin. */
export function branchDistanceKm(
  branch: Pick<BranchRoutingState, "latitude" | "longitude">,
  point: { latitude?: number; longitude?: number } | null
): number | null {
  if (
    branch.latitude === null ||
    branch.longitude === null ||
    point?.latitude === undefined ||
    point?.longitude === undefined
  ) {
    return null
  }
  return round1(haversineDistanceKm(branch.latitude, branch.longitude, point.latitude, point.longitude))
}

export type CoveragePincode = {
  postal_code: string
  latitude: number
  longitude: number
  /** Branches whose (active) delivery areas cover this pincode, whatever their state. */
  covered_by: string[]
  /** Shoppers who asked to be told when the store delivers here (last 30 days). */
  requests: number
}

/** How far around each branch pin the coverage view looks for pincodes. */
const NEARBY_KM = 15
/** Upper bound on pincodes returned, nearest to a branch first. */
const MAX_PINCODES = 800

/**
 * Pincodes around the seller's branches and which branches' delivery areas
 * cover each one, plus pincodes named in pincode areas and pincodes shoppers
 * asked for. Coordinates are India Post centroids, so a pincode counts as
 * covered when its centre is inside an area.
 */
export async function buildSellerCoverage(
  container: MedusaContainer,
  sellerId: string,
  branches: BranchRoutingState[],
  options: { requestDays?: number } = {}
): Promise<CoveragePincode[]> {
  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const days = options.requestDays ?? 30
  const [areaRows, requests] = await Promise.all([
    service.listStoreDeliveryAreas({ seller_id: sellerId }, { take: null }),
    service.listServiceabilityRequests(
      { seller_id: sellerId, created_at: { $gte: new Date(Date.now() - days * 86_400_000) } },
      { select: ["postal_code"], take: null }
    ),
  ])
  const areas = (areaRows as unknown as NativeDeliveryAreaRow[]).filter(
    (a) => a.is_active !== false && !!a.stock_location_id
  )

  const requestCount = new Map<string, number>()
  for (const r of requests as { postal_code: string }[]) {
    const code = r.postal_code?.trim()
    if (code) requestCount.set(code, (requestCount.get(code) ?? 0) + 1)
  }

  const pins = branches.filter(
    (b): b is BranchRoutingState & { latitude: number; longitude: number } =>
      b.latitude !== null && b.longitude !== null
  )
  const reach = Math.max(
    NEARBY_KM,
    ...areas.map((a) => (typeof a.radius_km === "number" ? a.radius_km + 2 : 0))
  )

  const candidates = new Map<string, { latitude: number; longitude: number; near: number }>()
  if (pins.length) {
    for (const c of listIndianPincodeCentroids()) {
      let near = Infinity
      for (const b of pins) {
        // Cheap box test before the great-circle distance.
        if (Math.abs(b.latitude - c.latitude) > reach / 100 || Math.abs(b.longitude - c.longitude) > reach / 100) {
          continue
        }
        near = Math.min(near, haversineDistanceKm(b.latitude, b.longitude, c.latitude, c.longitude))
      }
      if (near <= reach) {
        candidates.set(c.postal_code, { latitude: c.latitude, longitude: c.longitude, near })
      }
    }
  }
  const extra = [
    ...areas.flatMap((a) => a.postal_codes ?? []),
    ...requestCount.keys(),
  ]
  for (const code of extra) {
    if (candidates.has(code)) continue
    const c = lookupIndianPincodeCentroid(code)
    if (c) candidates.set(code, { ...c, near: 0 })
  }

  const ranked = [...candidates.entries()].sort((a, b) => a[1].near - b[1].near).slice(0, MAX_PINCODES)
  const branchOfArea = new Map(areas.map((a) => [a.id, a.stock_location_id as string]))

  return ranked
    .map(([postal_code, c]) => {
      const covered = evaluateDeliveryAreas(areas, {
        postal_code,
        latitude: c.latitude,
        longitude: c.longitude,
      })
        .filter((r) => r.is_deliverable)
        .map((r) => branchOfArea.get(r.area_id) as string)
      return {
        postal_code,
        latitude: c.latitude,
        longitude: c.longitude,
        covered_by: [...new Set(covered)],
        requests: requestCount.get(postal_code) ?? 0,
      }
    })
    .sort((a, b) => a.postal_code.localeCompare(b.postal_code))
}
