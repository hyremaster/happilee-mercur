import { describe, expect, it } from "bun:test"
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules, StoreDeliveryAreaType } from "@mercurjs/types"

import { findServingBranch, findServingBranches } from "../branch-serviceability"

type Area = {
  id: string
  stock_location_id: string | null
  postal_codes: string[]
}

type Detail = {
  stock_location_id: string
  is_active?: boolean
  is_online_enabled?: boolean
}

function containerWith(areas: Area[], details: Detail[]): MedusaContainer {
  const service = {
    async listStoreDeliveryAreas() {
      return areas.map((a) => ({
        id: a.id,
        seller_id: "sel_1",
        area_name: a.id,
        area_type: StoreDeliveryAreaType.PINCODES,
        is_active: true,
        center_lat: null,
        center_lng: null,
        radius_km: null,
        polygon: null,
        postal_codes: a.postal_codes,
        stock_location_id: a.stock_location_id,
      }))
    },
    async listStoreLocationDetails(filter: { stock_location_id?: string[] }) {
      const ids = new Set(filter.stock_location_id ?? [])
      return details
        .filter((d) => ids.has(d.stock_location_id))
        .map((d) => ({ latitude: null, longitude: null, is_active: true, is_online_enabled: true, ...d }))
    },
  }
  const query = {
    async graph(input: { filters: { id: string } }) {
      return { data: [{ id: input.filters.id, name: `Branch ${input.filters.id}` }] }
    },
  }
  return {
    resolve: (key: string) => {
      if (key === MercurModules.MARKETPLACE_PROFILE) return service
      if (key === ContainerRegistrationKeys.QUERY) return query
      throw new Error(`unexpected resolve ${key}`)
    },
  } as unknown as MedusaContainer
}

describe("findServingBranches: branches switched off for online orders (D-023)", () => {
  it("skips a covering branch whose online orders are off", async () => {
    const container = containerWith(
      [
        { id: "gift", stock_location_id: "sloc_gift", postal_codes: ["695011"] },
        { id: "pharmacy", stock_location_id: "sloc_pharmacy", postal_codes: ["695011"] },
      ],
      [{ stock_location_id: "sloc_gift", is_online_enabled: false }]
    )

    expect(await findServingBranches(container, "sel_1", { postal_code: "695011" })).toEqual({
      deliverable: true,
      branches: ["sloc_pharmacy"],
    })
  })

  it("does not deliver when only switched-off or inactive branches cover the pincode", async () => {
    const container = containerWith(
      [
        { id: "gift", stock_location_id: "sloc_gift", postal_codes: ["695024"] },
        { id: "warehouse", stock_location_id: "sloc_wh", postal_codes: ["695024"] },
      ],
      [
        { stock_location_id: "sloc_gift", is_online_enabled: false },
        { stock_location_id: "sloc_wh", is_active: false },
      ]
    )

    const result = await findServingBranch(container, "sel_1", { postal_code: "695024" })
    expect(result.deliverable).toBe(false)
    expect(
      (await findServingBranches(container, "sel_1", { postal_code: "695024" }, { branchesOnly: true }))
        .deliverable
    ).toBe(false)
  })

  it("keeps branches with no detail row and areas without a branch", async () => {
    const container = containerWith(
      [
        { id: "new", stock_location_id: "sloc_new", postal_codes: ["695004"] },
        { id: "store-wide", stock_location_id: null, postal_codes: ["695005"] },
      ],
      []
    )

    expect(await findServingBranches(container, "sel_1", { postal_code: "695004" })).toEqual({
      deliverable: true,
      branches: ["sloc_new"],
    })
    expect(await findServingBranches(container, "sel_1", { postal_code: "695005" })).toEqual({
      deliverable: true,
      branches: [],
    })
  })
})
