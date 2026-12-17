import rawCentroids from "./india-pincode-centroids.json"

const INDIAN_PINCODE_RE = /^[1-9]\d{5}$/

const CENTROIDS = rawCentroids as unknown as Record<string, [number, number]>

export type ResolvedCoordinates = {
  latitude?: number
  longitude?: number
  /** True when coordinates came from the static India pincode centroid table rather than GPS / map pin. */
  resolvedFromPostalCode: boolean
}

/**
 * Look up the geographic centroid for a 6-digit Indian pincode using the
 * bundled open India Post (`data.gov.in`, outlier-filtered) dataset.
 *
 * Returns `null` for non-Indian, malformed, or unknown pincodes.
 */
export function lookupIndianPincodeCentroid(
  postalCode?: string | null
): { latitude: number; longitude: number } | null {
  if (!postalCode) return null
  const normalized = postalCode.trim()
  if (!INDIAN_PINCODE_RE.test(normalized)) return null
  const entry = CENTROIDS[normalized]
  if (!entry) return null
  return { latitude: entry[0], longitude: entry[1] }
}

/**
 * Return exact customer coordinates when present; otherwise fall back to the
 * Indian pincode centroid so Area Sense `geo_locations` polygons can evaluate
 * pincode-only browsing and non-GPS clients at zero external geocoding cost.
 */
export function resolveCustomerCoordinates(location: {
  postal_code?: string | null
  latitude?: number
  longitude?: number
}): ResolvedCoordinates {
  if (location.latitude !== undefined && location.longitude !== undefined) {
    return {
      latitude: location.latitude,
      longitude: location.longitude,
      resolvedFromPostalCode: false,
    }
  }
  const centroid = lookupIndianPincodeCentroid(location.postal_code)
  if (centroid) {
    return {
      latitude: centroid.latitude,
      longitude: centroid.longitude,
      resolvedFromPostalCode: true,
    }
  }
  return { resolvedFromPostalCode: false }
}

/** Every known pincode centroid, for coverage views. */
export function listIndianPincodeCentroids(): Array<{
  postal_code: string
  latitude: number
  longitude: number
}> {
  return Object.entries(CENTROIDS).map(([postal_code, [latitude, longitude]]) => ({
    postal_code,
    latitude,
    longitude,
  }))
}
