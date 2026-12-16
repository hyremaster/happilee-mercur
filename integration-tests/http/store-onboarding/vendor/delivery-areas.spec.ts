import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { createAdminUser, adminHeaders } from "../../../helpers/create-admin-user"
import { createSellerUser } from "../../../helpers/create-seller-user"
import { createSellerDefaultsWorkflow } from "@mercurjs/core/workflows"
import { MercurModules } from "@mercurjs/types"

jest.setTimeout(50000)

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api, dbConnection }) => {
    describe("Vendor - Store Onboarding - Delivery Areas", () => {
      let appContainer: MedusaContainer
      let sellerA: any
      let headersA: any
      let headersB: any

      beforeAll(async () => {
        appContainer = getContainer()
      })

      beforeEach(async () => {
        await createSellerDefaultsWorkflow(appContainer).run()
        await createAdminUser(dbConnection, adminHeaders, appContainer)

        const a = await createSellerUser(appContainer, {
          email: "areas-a@test.com",
          name: "Areas Store A",
        })
        sellerA = a.seller
        headersA = a.headers

        const b = await createSellerUser(appContainer, {
          email: "areas-b@test.com",
          name: "Areas Store B",
        })
        headersB = b.headers
      })

      const path = (sellerId: string) =>
        `/vendor/store-onboarding/${sellerId}/delivery-areas`

      // Thiruvananthapuram, inside the 5 km radius used below.
      const CENTER = { lat: 8.5241, lng: 76.9366 }
      const SQUARE = {
        type: "Polygon",
        coordinates: [
          [
            [76.90, 8.50],
            [76.97, 8.50],
            [76.97, 8.56],
            [76.90, 8.56],
            [76.90, 8.50],
          ],
        ],
      }

      const create = (body: Record<string, unknown>, headers = headersA) =>
        api.post(path(sellerA.id), body, headers).catch((e: any) => e.response)

      it("creates radius, polygon, pincode and store-wide areas and lists them", async () => {
        const radius = await create({
          area_name: "City 5 km",
          area_type: "radius",
          center_lat: CENTER.lat,
          center_lng: CENTER.lng,
          radius_km: 5,
        })
        expect(radius.status).toBe(201)
        expect(radius.data.delivery_area).toMatchObject({
          area_name: "City 5 km",
          area_type: "radius",
          radius_km: 5,
          is_active: true,
          stock_location_id: null,
        })
        expect((await create({ area_name: "Square", area_type: "polygon", polygon: SQUARE })).status).toBe(201)
        expect(
          (await create({ area_name: "Pincodes", area_type: "pincodes", postal_codes: ["695004", " 695001 "] })).status
        ).toBe(201)
        expect((await create({ area_name: "Everywhere", area_type: "all" })).status).toBe(201)

        const list = await api.get(path(sellerA.id), headersA)
        expect(list.status).toBe(200)
        expect(list.data.delivery_areas.map((a: any) => a.area_type)).toEqual(["radius", "polygon", "pincodes", "all"])
        const pincodes = list.data.delivery_areas.find((a: any) => a.area_type === "pincodes")
        expect(pincodes.postal_codes.sort()).toEqual(["695001", "695004"])
      })

      it("refuses an area without the geometry its type needs", async () => {
        expect((await create({ area_name: "No centre", area_type: "radius", radius_km: 5 })).status).toBe(400)
        expect((await create({ area_name: "No pincodes", area_type: "pincodes", postal_codes: [] })).status).toBe(400)
        expect(
          (await create({ area_name: "Line", area_type: "polygon", polygon: { type: "Polygon", coordinates: [[[76.9, 8.5], [76.97, 8.5]]] } }))
            .status
        ).toBe(400)
        const list = await api.get(path(sellerA.id), headersA)
        expect(list.data.delivery_areas).toHaveLength(0)
      })

      it("updates an area, clearing old geometry when the type changes", async () => {
        const created = await create({
          area_name: "City 5 km",
          area_type: "radius",
          center_lat: CENTER.lat,
          center_lng: CENTER.lng,
          radius_km: 5,
        })
        const id = created.data.delivery_area.id

        const switched = await api.post(
          `${path(sellerA.id)}/${id}`,
          { area_name: "Central pincodes", area_type: "pincodes", postal_codes: ["695001"] },
          headersA
        )
        expect(switched.status).toBe(200)
        expect(switched.data.delivery_area).toMatchObject({
          id,
          area_name: "Central pincodes",
          area_type: "pincodes",
          postal_codes: ["695001"],
          center_lat: null,
          radius_km: null,
        })

        const off = await api.post(`${path(sellerA.id)}/${id}`, { is_active: false }, headersA)
        expect(off.data.delivery_area.is_active).toBe(false)
      })

      it("deletes a single delivery area", async () => {
        const first = await create({ area_name: "Kochi Central", area_type: "pincodes", postal_codes: ["682001"] })
        await create({ area_name: "Edappally", area_type: "pincodes", postal_codes: ["682024"] })

        const del = await api.delete(`${path(sellerA.id)}/${first.data.delivery_area.id}`, headersA)
        expect(del.status).toBe(200)
        expect(del.data.deleted).toBe(true)

        const list = await api.get(path(sellerA.id), headersA)
        expect(list.data.delivery_areas.map((a: any) => a.area_name)).toEqual(["Edappally"])
      })

      it("tests a pincode or location against the areas", async () => {
        await create({
          area_name: "City 5 km",
          area_type: "radius",
          center_lat: CENTER.lat,
          center_lng: CENTER.lng,
          radius_km: 5,
        })
        await create({ area_name: "Pincodes", area_type: "pincodes", postal_codes: ["682001"] })

        const inside = await api.post(
          `/vendor/store-onboarding/${sellerA.id}/delivery-areas-test`,
          { latitude: 8.51, longitude: 76.94 },
          headersA
        )
        expect(inside.status).toBe(200)
        expect(inside.data).toMatchObject({ deliverable: true })
        expect(inside.data.matched_areas.map((a: any) => a.area_name)).toEqual(["City 5 km"])

        const byPincode = await api.post(
          `/vendor/store-onboarding/${sellerA.id}/delivery-areas-test`,
          { postal_code: "682001" },
          headersA
        )
        expect(byPincode.data.matched_areas.map((a: any) => a.area_name)).toEqual(["Pincodes"])

        const outside = await api.post(
          `/vendor/store-onboarding/${sellerA.id}/delivery-areas-test`,
          { latitude: 28.61, longitude: 77.21 },
          headersA
        )
        expect(outside.data).toMatchObject({ deliverable: false, matched_areas: [] })
      })

      it("blocks access to another seller's store", async () => {
        await expect(api.get(path(sellerA.id), headersB)).rejects.toMatchObject({
          response: { status: expect.any(Number) },
        })
        const res = await create({ area_name: "Theirs", area_type: "all" }, headersB)
        expect(res.status).toBeGreaterThanOrEqual(400)
        const list = await api.get(path(sellerA.id), headersA)
        expect(list.data.delivery_areas).toHaveLength(0)
      })
    })
  },
})
