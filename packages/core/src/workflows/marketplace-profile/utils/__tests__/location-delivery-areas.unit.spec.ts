import { describe, expect, it } from "bun:test"
import { MercurModules, StoreCommerceType, StoreFulfillmentMethod } from "@mercurjs/types"

import {
  deleteLocationDeliveryAreas,
  refreshStoreProfileCommerceRollup,
  syncLocationDeliveryAreas,
} from "../location-delivery-areas"

type AreaRow = {
  id: string
  seller_id: string
  area_sense_id: string
  area_name: string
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
  const details: Array<{
    stock_location_id: string
    commerce_type: string | null
    fulfillment_methods: string[] | null
  }> = [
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
    async updateStoreProfiles(patch: { id: string; commerce_type?: string | null; fulfillment_methods?: string[] | null }) {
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

describe("location-delivery-areas", () => {
  it("syncs areas for one location without touching another location's areas", async () => {
    const { container, getRows } = makeMockContainer([
      {
        id: "a1",
        seller_id: "sel_1",
        area_sense_id: "101",
        area_name: "Attingal 5km",
        stock_location_id: "sloc_1",
        metadata: null,
      },
      {
        id: "a2",
        seller_id: "sel_1",
        area_sense_id: "102",
        area_name: "Varkala 5km",
        stock_location_id: "sloc_2",
        metadata: null,
      },
      {
        id: "a3",
        seller_id: "sel_1",
        area_sense_id: "103",
        area_name: "Unassigned Zone",
        stock_location_id: null,
        metadata: null,
      },
    ])

    // Replace sloc_1's areas with [103 (claimed from unassigned), 104 (brand new)]
    const result = await syncLocationDeliveryAreas(container, "sel_1", "sloc_1", [
      { area_sense_id: "103", area_name: "Unassigned Zone" },
      { area_sense_id: "104", area_name: "Attingal East" },
    ])

    expect(result.map((r) => r.area_sense_id).sort()).toEqual(["103", "104"])
    // sloc_2's area (102) MUST stay untouched; sloc_1's removed area (101) is deleted.
    expect(getRows().map((r) => [r.area_sense_id, r.stock_location_id])).toEqual([
      ["102", "sloc_2"],
      ["103", "sloc_1"],
      ["104", "sloc_1"],
    ])
  })

  it("rejects assigning an Area Sense zone already owned by another location", async () => {
    const { container } = makeMockContainer([
      {
        id: "a2",
        seller_id: "sel_1",
        area_sense_id: "102",
        area_name: "Varkala 5km",
        stock_location_id: "sloc_2",
        metadata: null,
      },
    ])

    await expect(
      syncLocationDeliveryAreas(container, "sel_1", "sloc_1", [
        { area_sense_id: "102", area_name: "Varkala 5km" },
      ])
    ).rejects.toThrow(/already assigned to another location/)
  })

  it("deletes only areas belonging to a deleted location", async () => {
    const { container, getRows } = makeMockContainer([
      {
        id: "a1",
        seller_id: "sel_1",
        area_sense_id: "101",
        area_name: "Attingal 5km",
        stock_location_id: "sloc_1",
        metadata: null,
      },
      {
        id: "a2",
        seller_id: "sel_1",
        area_sense_id: "102",
        area_name: "Varkala 5km",
        stock_location_id: "sloc_2",
        metadata: null,
      },
    ])

    await deleteLocationDeliveryAreas(container, "sel_1", "sloc_1")
    expect(getRows().map((r) => r.area_sense_id)).toEqual(["102"])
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
