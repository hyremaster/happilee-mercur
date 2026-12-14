import { describe, expect, it } from "bun:test"

import {
  evaluateDeliveryAreas,
  haversineDistanceKm,
  isPointInPolygon,
  matchesPostalCode,
  normalizeGeoJsonPolygon,
} from "../delivery-area-matcher"

describe("delivery-area-matcher", () => {
  it("evaluates radius areas accurately (inside, outside, and pincode centroid fallback)", () => {
    // KX Pharma Attingal center (8.696, 76.815), 5 km radius
    const attingal = {
      id: "sdarea_att",
      area_type: "radius",
      is_active: true,
      center_lat: 8.696,
      center_lng: 76.815,
      radius_km: 5,
    }

    // Exact point 0 km away -> deliverable
    expect(
      evaluateDeliveryAreas([attingal], { latitude: 8.696, longitude: 76.815 })[0]
        .is_deliverable
    ).toBe(true)

    // Point ~25 km away (Trivandrum city) -> not deliverable
    expect(
      evaluateDeliveryAreas([attingal], { latitude: 8.504, longitude: 76.955 })[0]
        .is_deliverable
    ).toBe(false)

    // Pincode 695101 (Attingal) without GPS -> resolves centroid inside 5 km -> deliverable
    expect(
      evaluateDeliveryAreas([attingal], { postal_code: "695101" })[0].is_deliverable
    ).toBe(true)

    // Pincode 682001 (Kochi) -> not deliverable
    expect(
      evaluateDeliveryAreas([attingal], { postal_code: "682001" })[0].is_deliverable
    ).toBe(false)

    // Haversine sanity check (~111.19 km per degree latitude)
    expect(haversineDistanceKm(8.0, 76.0, 9.0, 76.0)).toBeGreaterThan(110)
    expect(haversineDistanceKm(8.0, 76.0, 9.0, 76.0)).toBeLessThan(112)
  })

  it("evaluates concave polygons, edges, and holes", () => {
    // L-shaped polygon in [lng, lat]
    const lShape = normalizeGeoJsonPolygon({
      type: "Polygon",
      coordinates: [
        [
          [76.0, 8.0],
          [76.2, 8.0],
          [76.2, 8.1],
          [76.1, 8.1],
          [76.1, 8.2],
          [76.0, 8.2],
        ],
      ],
    })
    // Auto-closed ring
    expect(lShape.coordinates[0][0]).toEqual(
      lShape.coordinates[0][lShape.coordinates[0].length - 1]
    )

    // Inside lower arm of L
    expect(isPointInPolygon(8.05, 76.15, lShape)).toBe(true)
    // Inside upper arm of L
    expect(isPointInPolygon(8.15, 76.05, lShape)).toBe(true)
    // Inside concave notch -> outside!
    expect(isPointInPolygon(8.15, 76.15, lShape)).toBe(false)
    // On boundary edge -> inclusive
    expect(isPointInPolygon(8.0, 76.1, lShape)).toBe(true)

    // Polygon with a hole
    const withHole = {
      type: "Polygon" as const,
      coordinates: [
        [
          [76.0, 8.0],
          [77.0, 8.0],
          [77.0, 9.0],
          [76.0, 9.0],
          [76.0, 8.0],
        ],
        [
          [76.4, 8.4],
          [76.6, 8.4],
          [76.6, 8.6],
          [76.4, 8.6],
          [76.4, 8.4],
        ],
      ],
    }
    expect(isPointInPolygon(8.2, 76.2, withHole)).toBe(true)
    expect(isPointInPolygon(8.5, 76.5, withHole)).toBe(false)
  })

  it("evaluates postal code lists, prefix wildcards, nationwide `all`, and inactive zones", () => {
    expect(matchesPostalCode("695101", ["695101", "695102"])).toBe(true)
    expect(matchesPostalCode(" 695 101 ", ["695101"])).toBe(true)
    expect(matchesPostalCode("695582", ["695*"])).toBe(true)
    expect(matchesPostalCode("682001", ["695*"])).toBe(false)

    const areas = [
      {
        id: "sdarea_pin",
        area_type: "pincodes",
        is_active: true,
        postal_codes: ["695101", "6950*"],
      },
      {
        id: "sdarea_paused",
        area_type: "all",
        is_active: false,
      },
      {
        id: "sdarea_all",
        area_type: "all",
        is_active: true,
      },
    ]

    const results = evaluateDeliveryAreas(areas, { postal_code: "695004" })
    expect(results).toEqual([
      { area_id: "sdarea_pin", area_type: "pincodes", is_deliverable: true },
      { area_id: "sdarea_paused", area_type: "all", is_deliverable: false },
      { area_id: "sdarea_all", area_type: "all", is_deliverable: true },
    ])
  })
})
