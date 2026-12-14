import type { GeoJsonPolygon } from "@mercurjs/types"
import { resolveCustomerCoordinates } from "./pincode-centroids"

export type NativeDeliveryAreaRow = {
  id: string
  area_name?: string | null
  area_type?: string | null
  is_active?: boolean | null
  center_lat?: number | null
  center_lng?: number | null
  radius_km?: number | null
  polygon?: GeoJsonPolygon | Record<string, unknown> | null
  postal_codes?: string[] | null
  stock_location_id?: string | null
}

export type MatchableCustomerLocation = {
  postal_code?: string | null
  latitude?: number | null
  longitude?: number | null
}

export type DeliveryAreaMatchResult = {
  area_id: string
  is_deliverable: boolean
  area_type: string | null
}

const EARTH_RADIUS_KM = 6371
const EDGE_EPSILON = 1e-9

/** Great-circle Haversine distance in km between two WGS84 points. */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** True when point (x, y) lies on line segment (ax, ay)-(bx, by) within epsilon. */
function isPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): boolean {
  const cross = (py - ay) * (bx - ax) - (px - ax) * (by - ay)
  if (Math.abs(cross) > EDGE_EPSILON) return false
  const minX = Math.min(ax, bx) - EDGE_EPSILON
  const maxX = Math.max(ax, bx) + EDGE_EPSILON
  const minY = Math.min(ay, by) - EDGE_EPSILON
  const maxY = Math.max(ay, by) + EDGE_EPSILON
  return px >= minX && px <= maxX && py >= minY && py <= maxY
}

/**
 * Edge-inclusive ray-casting point-in-ring test over a GeoJSON ring (`[lng, lat][]`).
 * Includes a fast bounding-box pre-check.
 */
export function isPointInRing(
  lat: number,
  lng: number,
  ring: number[][]
): boolean {
  if (!Array.isArray(ring) || ring.length < 3) return false

  let minLng = Infinity
  let maxLng = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  for (const pt of ring) {
    if (!Array.isArray(pt) || pt.length < 2) return false
    const [x, y] = pt
    if (x < minLng) minLng = x
    if (x > maxLng) maxLng = x
    if (y < minLat) minLat = y
    if (y > maxLat) maxLat = y
  }
  if (
    lng < minLng - EDGE_EPSILON ||
    lng > maxLng + EDGE_EPSILON ||
    lat < minLat - EDGE_EPSILON ||
    lat > maxLat + EDGE_EPSILON
  ) {
    return false
  }

  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]

    if (isPointOnSegment(lng, lat, xj, yj, xi, yi)) {
      return true
    }

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersects) {
      inside = !inside
    }
  }
  return inside
}

/**
 * Test whether `(lat, lng)` falls inside a GeoJSON Polygon
 * (`coordinates[0]` is outer ring; `coordinates[1..n]` are optional hole rings).
 */
export function isPointInPolygon(
  lat: number,
  lng: number,
  polygon: GeoJsonPolygon | Record<string, unknown> | null | undefined
): boolean {
  if (!polygon || polygon.type !== "Polygon" || !Array.isArray(polygon.coordinates)) {
    return false
  }
  const rings = polygon.coordinates as number[][][]
  if (!rings.length) return false
  if (!isPointInRing(lat, lng, rings[0])) return false
  // Exclude points strictly inside any hole ring.
  for (let i = 1; i < rings.length; i++) {
    if (isPointInRing(lat, lng, rings[i])) {
      return false
    }
  }
  return true
}

/** Normalize a postal code string (trim + uppercase, collapse spaces). */
export function normalizePostalCode(code: string): string {
  return code.trim().replace(/\s+/g, "").toUpperCase()
}

/** Normalize and deduplicate a list of postal codes / prefix patterns (`695*`). */
export function normalizePostalCodeList(codes: string[]): string[] {
  const seen = new Set<string>()
  for (const raw of codes) {
    const norm = normalizePostalCode(raw)
    if (norm) seen.add(norm)
  }
  return [...seen]
}

/** True when `postalCode` matches any entry in `patterns` (exact or trailing `*` prefix). */
export function matchesPostalCode(
  postalCode: string | null | undefined,
  patterns: string[] | null | undefined
): boolean {
  if (!postalCode || !patterns?.length) return false
  const normalized = normalizePostalCode(postalCode)
  if (!normalized) return false

  for (const raw of patterns) {
    const pattern = normalizePostalCode(raw)
    if (!pattern) continue
    if (pattern.endsWith("*")) {
      const prefix = pattern.slice(0, -1)
      if (prefix && normalized.startsWith(prefix)) return true
    } else if (normalized === pattern) {
      return true
    }
  }
  return false
}

/** Ensure every GeoJSON Polygon ring is closed (first point === last point). */
export function normalizeGeoJsonPolygon(
  polygon: GeoJsonPolygon
): GeoJsonPolygon {
  return {
    type: "Polygon",
    coordinates: polygon.coordinates.map((ring) => {
      if (ring.length < 3) return ring
      const first = ring[0]
      const last = ring[ring.length - 1]
      if (first[0] === last[0] && first[1] === last[1]) {
        return ring
      }
      return [...ring, [first[0], first[1]]]
    }),
  }
}

/** Evaluate whether a single native delivery area covers the given customer location. */
export function matchesDeliveryArea(
  area: NativeDeliveryAreaRow,
  location: {
    postal_code?: string
    latitude?: number
    longitude?: number
  }
): boolean {
  if (area.is_active === false) {
    return false
  }

  const hasCoords =
    typeof location.latitude === "number" &&
    Number.isFinite(location.latitude) &&
    typeof location.longitude === "number" &&
    Number.isFinite(location.longitude)
  const hasPostal = Boolean(location.postal_code?.trim())

  switch (area.area_type) {
    case "all":
      return hasCoords || hasPostal

    case "radius": {
      if (
        !hasCoords ||
        typeof area.center_lat !== "number" ||
        typeof area.center_lng !== "number" ||
        typeof area.radius_km !== "number" ||
        area.radius_km <= 0
      ) {
        return false
      }
      return (
        haversineDistanceKm(
          location.latitude as number,
          location.longitude as number,
          area.center_lat,
          area.center_lng
        ) <= area.radius_km
      )
    }

    case "polygon": {
      if (!hasCoords || !area.polygon) return false
      return isPointInPolygon(
        location.latitude as number,
        location.longitude as number,
        area.polygon
      )
    }

    case "pincodes": {
      if (!hasPostal) return false
      return matchesPostalCode(location.postal_code, area.postal_codes)
    }

    default:
      return false
  }
}

/**
 * Evaluate all delivery areas for a customer location in-process (< 1 ms).
 * Automatically resolves an India Post pincode centroid when `postal_code` is
 * provided without explicit GPS coordinates (exact coordinates always win).
 */
export function evaluateDeliveryAreas(
  areas: NativeDeliveryAreaRow[],
  location: MatchableCustomerLocation
): DeliveryAreaMatchResult[] {
  const cleanLocation = {
    ...(location.postal_code?.trim()
      ? { postal_code: location.postal_code.trim() }
      : {}),
    ...(typeof location.latitude === "number" && Number.isFinite(location.latitude)
      ? { latitude: location.latitude }
      : {}),
    ...(typeof location.longitude === "number" && Number.isFinite(location.longitude)
      ? { longitude: location.longitude }
      : {}),
  }
  const resolved = resolveCustomerCoordinates(cleanLocation)
  const effectiveLocation = {
    postal_code: cleanLocation.postal_code,
    latitude: resolved.latitude,
    longitude: resolved.longitude,
  }

  return areas.map((area) => ({
    area_id: area.id,
    area_type: area.area_type ?? null,
    is_deliverable: matchesDeliveryArea(area, effectiveLocation),
  }))
}
