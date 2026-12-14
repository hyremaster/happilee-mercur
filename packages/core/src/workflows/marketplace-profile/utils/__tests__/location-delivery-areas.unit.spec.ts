import { describe, expect, it } from "bun:test"
import {
  MercurModules,
  StoreCommerceType,
  StoreDeliveryAreaType,
  StoreFulfillmentMethod,
} from "@mercurjs/types"

import {
  deleteLocationDeliveryAreas,
  refreshStoreProfileCommerceRollup,
  syncLocationDeliveryAreas,
} from "../location-delivery-areas"

type AreaRow = {
  id: string
  seller_id: string
  area_name: string
  area_type: string | null
  is_active: boolean
  center_lat: number | null
  center_lng: number | null
  radius_km: number | null
  polygon: unknown
  postal_codes: string[] | null
  stock_location_id: string | null
  metadata: Record<string, unknown> | null
}

function makeMockContainer(initialAreas: AreaRow[]) {
  let rows: AreaRow[] = initialAreas.map((r) => ({ ...r }))
  let seq = 1
  const profiles: Array<{
    id: string
    seller_id: string
    commerce_type: string | null
    fulfillment_methods: string[] | null
  }> = [
    {
      id: "prof_1",
      seller_id: "sel_1",
      commerce_type: null,
      fulfillment_methods: null,
    },
  ]
  const details = [
    {
      stock_location_id: "sloc_1",
      commerce_type: StoreCommerceType.LOCAL_DELIVERY,
      fulfillment_methods: [StoreFulfillmentMethod.DELIVERY, StoreFulfillmentMethod.PICKUP],
    },
    {
      stock_location_id: "sloc_2",
      commerce_type: StoreCommerceType.ECOMMERCE_SHIPPING,
      fulfillment_methods: [StoreFulfillmentMethod.SHIPPING],
    },
  ]

  const service = {
    async listStoreDeliveryAreas(filter: { seller_id?: string; stock_location_id?: string }) {
      return rows.filter(
        (r) =>
          (!filter.seller_id || r.seller_id === filter.seller_id) &&
          (filter.stock_location_id === undefined ||
            r.stock_location_id === filter.stock_location_id)
      )
    },
    async deleteStoreDeliveryAreas(ids: string[]) {
      const idSet = new Set(ids)
      rows = rows.filter((r) => !idSet.has(r.id))
    },
    async updateStoreDeliveryAreas(patch: Partial<AreaRow> & { id: string }) {
      const target = rows.find((r) => r.id === patch.id)
      if (target) Object.assign(target, patch)
      return target
    },
    async createStoreDeliveryAreas(items: Omit<AreaRow, "id">[]) {
      const created = items.map((item) => ({ ...item, id: `sdarea_new_${seq++}` }))
      rows.push(...created)
      return created
    },
    async listStoreProfiles(filter: { seller_id: string }) {
      return profiles.filter((p) => p.seller_id === filter.seller_id)
    },
    async updateStoreProfiles(patch: {
      id: string
      commerce_type?: string | null
      fulfillment_methods?: string[] | null
    }) {
      const p = profiles.find((row) => row.id === patch.id)
      if (p) Object.assign(p, patch)
      return p
    },
    async listStoreLocationDetails(filter: { stock_location_id: string[] }) {
      const set = new Set(filter.stock_location_id)
      return details.filter((d) => set.has(d.stock_location_id))
    },
  }

  const query = {
    async graph() {
      return {
        data: [{ stock_location_id: "sloc_1" }, { stock_location_id: "sloc_2" }],
      }
    },
  }

  const container = {
    resolve(key: string) {
      if (key === MercurModules.MARKETPLACE_PROFILE) return service
      return query
    },
  } as unknown as Parameters<typeof syncLocationDeliveryAreas>[0]

  return { container, getRows: () => rows, getProfile: () => profiles[0] }
}

describe("location-delivery-areas (native)", () => {
  it("syncs areas for one location (update, create, delete) without touching sibling locations", async () => {
    const { container, getRows } = makeMockContainer([
      {
        id: "sdarea_1",
        seller_id: "sel_1",
        area_name: "Attingal 5km",
        area_type: "radius",
        is_active: true,
        center_lat: 8.696,
        center_lng: 76.815,
        radius_km: 5,
        polygon: null,
        postal_codes: null,
        stock_location_id: "sloc_1",
        metadata: null,
      },
      {
        id: "sdarea_2",
        seller_id: "sel_1",
        area_name: "Attingal Old",
        area_type: "pincodes",
        is_active: true,
        center_lat: null,
        center_lng: null,
        radius_km: null,
        polygon: null,
        postal_codes: ["695101"],
        stock_location_id: "sloc_1",
        metadata: null,
      },
      {
        id: "sdarea_sibling",
        seller_id: "sel_1",
        area_name: "Varkala 5km",
        area_type: "radius",
        is_active: true,
        center_lat: 8.737,
        center_lng: 76.716,
        radius_km: 5,
        polygon: null,
        postal_codes: null,
        stock_location_id: "sloc_2",
        metadata: null,
      },
    ])

    const result = await syncLocationDeliveryAreas(container, "sel_1", "sloc_1", [
      {
        id: "sdarea_1",
        area_name: "Attingal 7km",
        area_type: StoreDeliveryAreaType.RADIUS,
        center_lat: 8.696,
        center_lng: 76.815,
        radius_km: 7,
      },
      {
        area_name: "Extra Pincodes",
        area_type: StoreDeliveryAreaType.PINCODES,
        postal_codes: [" 695102 ", "695102", "695103"],
      },
    ])

    expect(result).toHaveLength(2)
    expect(result.find((r) => r.id === "sdarea_1")?.radius_km).toBe(7)
    expect(result.find((r) => r.area_name === "Extra Pincodes")?.postal_codes).toEqual([
      "695102",
      "695103",
    ])
    // Sibling area stays untouched; removed sloc_1 area (sdarea_2) is deleted.
    expect(getRows().map((r) => [r.id, r.stock_location_id])).toEqual([
      ["sdarea_1", "sloc_1"],
      ["sdarea_sibling", "sloc_2"],
      ["sdarea_new_1", "sloc_1"],
    ])
  })

  it("rejects modifying an area id owned by another location", async () => {
    const { container } = makeMockContainer([
      {
        id: "sdarea_sibling",
        seller_id: "sel_1",
        area_name: "Varkala 5km",
        area_type: "radius",
        is_active: true,
        center_lat: 8.737,
        center_lng: 76.716,
        radius_km: 5,
        polygon: null,
        postal_codes: null,
        stock_location_id: "sloc_2",
        metadata: null,
      },
    ])

    await expect(
      syncLocationDeliveryAreas(container, "sel_1", "sloc_1", [
        {
          id: "sdarea_sibling",
          area_name: "Hijacked",
          area_type: StoreDeliveryAreaType.ALL,
        },
      ])
    ).rejects.toThrow(/belongs to another location/)
  })

  it("deletes only areas belonging to a deleted location", async () => {
    const { container, getRows } = makeMockContainer([
      {
        id: "sdarea_1",
        seller_id: "sel_1",
        area_name: "Attingal 5km",
        area_type: "radius",
        is_active: true,
        center_lat: 8.696,
        center_lng: 76.815,
        radius_km: 5,
        polygon: null,
        postal_codes: null,
        stock_location_id: "sloc_1",
        metadata: null,
      },
      {
        id: "sdarea_2",
        seller_id: "sel_1",
        area_name: "Varkala 5km",
        area_type: "radius",
        is_active: true,
        center_lat: 8.737,
        center_lng: 76.716,
        radius_km: 5,
        polygon: null,
        postal_codes: null,
        stock_location_id: "sloc_2",
        metadata: null,
      },
    ])

    await deleteLocationDeliveryAreas(container, "sel_1", "sloc_1")
    expect(getRows().map((r) => r.id)).toEqual(["sdarea_2"])
  })

  it("rolls up per-location commerce_type and fulfillment_methods onto store_profile", async () => {
    const { container, getProfile } = makeMockContainer([])
    await refreshStoreProfileCommerceRollup(container, "sel_1")
    expect(getProfile().commerce_type).toBe(StoreCommerceType.LOCAL_DELIVERY)
    expect(getProfile().fulfillment_methods?.sort()).toEqual([
      StoreFulfillmentMethod.DELIVERY,
      StoreFulfillmentMethod.PICKUP,
      StoreFulfillmentMethod.SHIPPING,
    ])
  })
})
