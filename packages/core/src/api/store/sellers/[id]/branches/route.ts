import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { isBranchPaused } from "../../../../../workflows/marketplace-profile/utils/branch-pause"
import { assertOpenSeller } from "../open-seller"

type LinkedStockLocationRow = {
  stock_location_id: string
  stock_location?: {
    id: string
    name: string
    address?: {
      address_1?: string | null
      address_2?: string | null
      city?: string | null
      province?: string | null
      postal_code?: string | null
      country_code?: string | null
      phone?: string | null
    } | null
  } | null
}

type LocationDetailRow = {
  stock_location_id: string
  is_active: boolean
  is_online_enabled?: boolean
  orders_paused?: boolean | null
  orders_paused_until?: Date | string | null
  latitude: number | null
  longitude: number | null
  opening_hours?: Record<string, unknown> | null
  timezone?: string
  prep_minutes?: number
  location_kind?: string
}

function parseOptionalNumber(raw: unknown, label: string): number | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined
  }
  const n = Number(raw)
  if (!Number.isFinite(n)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${label} must be a valid number.`
    )
  }
  return n
}

/** Great-circle distance in km rounded to 2 decimals. */
function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 100) / 100
}

/**
 * GET /store/sellers/:id/branches
 *
 * Public list of active branches (stock locations) for an OPEN seller.
 * Powers the `#stores` directory page and lets the storefront resolve a branch
 * name, address, phone, and opening hours from `serviceability.location_id`
 * before checkout.
 *
 * Query params:
 * - `online_only`: `"true"` to return only online-enabled fulfillment branches
 * - `kind`: filter by `location_kind` (e.g. `"store"`, `"hub"`, `"warehouse"`)
 * - `lat` & `lng` (or `latitude` & `longitude`): computes `distance_km` and sorts nearest-first
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id: sellerId } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const q = req.query as Record<string, unknown>
  const onlineOnly = q.online_only === "true" || q.online_only === true
  const kindFilter =
    typeof q.kind === "string" && q.kind.trim()
      ? q.kind.trim().toLowerCase()
      : null

  const lat = parseOptionalNumber(q.lat ?? q.latitude, "lat")
  const lng = parseOptionalNumber(q.lng ?? q.longitude, "lng")
  if ((lat === undefined) !== (lng === undefined)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Send lat and lng together."
    )
  }
  const hasCoords = lat !== undefined && lng !== undefined

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const profileService = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const { data: rawLinks } = await query.graph({
    entity: "stock_location_seller",
    fields: [
      "stock_location_id",
      "stock_location.id",
      "stock_location.name",
      "stock_location.address.address_1",
      "stock_location.address.address_2",
      "stock_location.address.city",
      "stock_location.address.province",
      "stock_location.address.postal_code",
      "stock_location.address.country_code",
      "stock_location.address.phone",
    ],
    filters: { seller_id: sellerId },
  })

  const links = (rawLinks as LinkedStockLocationRow[]).filter(
    (l) => Boolean(l.stock_location?.id)
  )
  const locationIds = links.map((l) => l.stock_location_id)

  const details: LocationDetailRow[] = locationIds.length
    ? await profileService.listStoreLocationDetails(
        { stock_location_id: locationIds },
        { take: null }
      )
    : []
  const detailByLocation = new Map(
    details.map((d) => [d.stock_location_id, d])
  )

  const branches = links
    .map((l) => {
      const loc = l.stock_location!
      const detail = detailByLocation.get(loc.id)
      const isActive = detail?.is_active ?? true
      if (!isActive) {
        return null
      }

      const isOnlineEnabled = detail?.is_online_enabled ?? true
      if (onlineOnly && (!isOnlineEnabled || isBranchPaused(detail))) {
        return null
      }

      const locationKind = (detail?.location_kind ?? "store").toLowerCase()
      if (kindFilter && locationKind !== kindFilter) {
        return null
      }

      const latitude =
        typeof detail?.latitude === "number" ? detail.latitude : null
      const longitude =
        typeof detail?.longitude === "number" ? detail.longitude : null
      const distance_km =
        hasCoords && latitude !== null && longitude !== null
          ? haversineKm(lat, lng, latitude, longitude)
          : undefined

      const addr = loc.address
      return {
        id: loc.id,
        name: loc.name,
        address: addr
          ? {
              address_1: addr.address_1 ?? null,
              address_2: addr.address_2 ?? null,
              city: addr.city ?? null,
              province: addr.province ?? null,
              postal_code: addr.postal_code ?? null,
              country_code: addr.country_code ?? null,
              phone: addr.phone ?? null,
            }
          : null,
        latitude,
        longitude,
        opening_hours: detail?.opening_hours ?? null,
        timezone: detail?.timezone ?? "Asia/Kolkata",
        prep_minutes: detail?.prep_minutes ?? 45,
        location_kind: detail?.location_kind ?? "store",
        is_online_enabled: isOnlineEnabled,
        ...(distance_km !== undefined ? { distance_km } : {}),
      }
    })
    .filter((b): b is NonNullable<typeof b> => b !== null)

  if (hasCoords) {
    branches.sort((a, b) => {
      const da = a.distance_km ?? Number.POSITIVE_INFINITY
      const db = b.distance_km ?? Number.POSITIVE_INFINITY
      if (da !== db) return da - db
      return a.name.localeCompare(b.name)
    })
  } else {
    branches.sort((a, b) => a.name.localeCompare(b.name))
  }

  res.json({
    branches,
    count: branches.length,
  })
}
