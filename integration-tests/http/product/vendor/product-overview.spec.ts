import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Row = {
  id: string
  title: string
  is_live: boolean
  can_go_live: boolean
  missing_required: string[]
  missing_recommended: string[]
  missing_attributes: { id: string; name: string }[]
  categories: { id: string }[]
  stock: unknown[]
  mrp: number | null
  price: number | null
}
type LibraryEntry = { id: string; name: string; source: string; in_categories: number; used_by: number; is_required: boolean; categories: { id: string }[] }

const statusOf = (p: Promise<{ status: number }>) => p.catch((e: { response: { status: number } }) => e.response)

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - products workspace", () => {
      let container: MedusaContainer
      let headers: Headers
      let otherHeaders: Headers
      let categoryId: string
      let otherCategoryId: string
      let requiredAttrId: string
      let readyId: string // photo, category, price; missing the required attribute
      let noPhotoId: string
      let liveId: string
      let foreignId: string

      const overview = async (qs = "") => (await api.get(`/vendor/product-overview${qs}`, headers)).data as {
        rows: Row[]
        count: number
        health: { total: number; live: number; not_live: number; ready: number; need_photo: number; views: Record<string, number> }
        has_sync: boolean
      }
      const rowOf = async (id: string) => (await api.get(`/vendor/product-overview/${id}`, headers)).data.product as Row

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        const a = await createSellerUser(container, { email: "products-a@test.com", name: "Products Store" })
        headers = a.headers
        const b = await createSellerUser(container, { email: "products-b@test.com", name: "Other Store" })
        otherHeaders = b.headers

        const productModule = container.resolve(Modules.PRODUCT)
        const [cat, otherCat] = await productModule.createProductCategories([
          { name: "Fever & pain", handle: "fever-pain", is_active: true },
          { name: "Skin care", handle: "skin-care", is_active: true },
        ])
        categoryId = cat.id
        otherCategoryId = otherCat.id

        // A marketplace attribute every product in "Fever & pain" must have.
        const attributes = container.resolve<{ createAttributes(d: Record<string, unknown>): Promise<{ id: string }> }>(MercurModules.ATTRIBUTE)
        const attr = await attributes.createAttributes({ name: "Composition", handle: "composition", ui_component: "text_area", is_required: true, source: "admin" })
        requiredAttrId = attr.id
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.PRODUCT]: { product_category_id: categoryId },
          [MercurModules.ATTRIBUTE]: { attribute_id: attr.id },
        })

        const channel = await container.resolve(Modules.SALES_CHANNEL).createSalesChannels({ name: "Products channel" })
        const create = async (h: Headers, body: Record<string, unknown>) =>
          (
            await api.post(
              "/vendor/products",
              {
                options: [{ title: "Pack", values: ["Strip"] }],
                variants: [{ title: "Strip", sku: `SKU-${String(body.title).slice(0, 4).toUpperCase()}`, options: { Pack: "Strip" }, prices: [{ currency_code: "usd", amount: 30 }], manage_inventory: false }],
                sales_channels: [{ id: channel.id }],
                ...body,
              },
              h
            )
          ).data.product.id as string
        readyId = await create(headers, { title: "Paracetamol tablet", status: "draft", images: [{ url: "https://example.com/p.jpg" }], categories: [{ id: categoryId }] })
        noPhotoId = await create(headers, { title: "Cough syrup", status: "draft", categories: [{ id: otherCategoryId }] })
        liveId = await create(headers, {
          title: "Sunscreen gel",
          status: "published",
          images: [{ url: "https://example.com/s.jpg" }],
          categories: [{ id: otherCategoryId }],
          description: "Lightweight, non-greasy gel with broad-spectrum protection for oily skin.",
        })
        foreignId = await create(otherHeaders, { title: "Other store item", status: "draft" })
      })

      it("lists only the store's products with what each needs to go live", async () => {
        const data = await overview()
        expect(data.rows.map((r) => r.id).sort()).toEqual([readyId, noPhotoId, liveId].sort())
        expect(data.health).toMatchObject({ total: 3, live: 1, not_live: 2, ready: 0, need_photo: 1 })
        expect(data.has_sync).toBe(false)

        const ready = data.rows.find((r) => r.id === readyId)!
        expect(ready.missing_required).toEqual(["attributes"])
        expect(ready.missing_attributes).toEqual([{ id: requiredAttrId, name: "Composition" }])
        expect(ready.can_go_live).toBe(false)
        expect(ready.mrp).toBe(30)
        expect(ready.price).toBe(30)
        expect(Array.isArray(ready.stock)).toBe(true)

        const noPhoto = data.rows.find((r) => r.id === noPhotoId)!
        expect(noPhoto.missing_required).toEqual(["photo"])
        expect(noPhoto.missing_recommended).toEqual(expect.arrayContaining(["description", "brand"]))

        const live = data.rows.find((r) => r.id === liveId)!
        expect(live).toMatchObject({ is_live: true, can_go_live: true, missing_required: [] })
        expect(live.missing_recommended).not.toContain("description")
      })

      it("filters by view, search and category, and pages", async () => {
        expect((await overview("?view=no_photo")).rows.map((r) => r.id)).toEqual([noPhotoId])
        expect((await overview("?view=live")).rows.map((r) => r.id)).toEqual([liveId])
        expect((await overview("?q=sku-para")).rows.map((r) => r.id)).toEqual([readyId])
        expect((await overview(`?category_id=${categoryId}`)).rows.map((r) => r.id)).toEqual([readyId])
        const page = await overview("?sort=name&limit=2&offset=0")
        expect(page.rows.map((r) => r.title)).toEqual(["Cough syrup", "Paracetamol tablet"])
        expect(page.count).toBe(3)
      })

      it("answers rows and counts separately, with the same results as together", async () => {
        const counts = (await api.get("/vendor/product-overview?part=counts", headers)).data
        const full = await overview()
        expect(counts.rows).toBeUndefined()
        expect(counts.health).toEqual(full.health)
        expect(counts.has_sync).toBe(false)
        expect(counts.categories.map((c: { id: string }) => c.id).sort()).toEqual([categoryId, otherCategoryId].sort())

        const queries = [
          "", "view=live", "view=not_live", "view=attention", "view=no_photo", "q=sku-para", "q=SYRUP", "q=100%25", "sort=name", "sort=low_stock",
          `category_id=${categoryId}`, "category_id=none", "brand_id=none", "source=synced", "source=manual", "sort=name&limit=2&offset=2", "sort=name&limit=2&offset=9",
        ]
        for (const query of queries) {
          const rows = (await api.get(`/vendor/product-overview?part=rows&${query}`, headers)).data
          const both = await overview(`?${query}`)
          expect({ query, rows: rows.rows, count: rows.count }).toEqual({ query, rows: both.rows, count: both.count })
          expect(rows.health).toBeUndefined()
        }
      })

      it("publishes only products that have everything they need", async () => {
        const first = await api.post("/vendor/product-batch", { action: "publish", product_ids: [readyId, noPhotoId] }, headers)
        expect(first.data.updated).toEqual([])
        expect(first.data.skipped).toEqual(
          expect.arrayContaining([
            { id: readyId, missing: ["attributes"] },
            { id: noPhotoId, missing: ["photo"] },
          ])
        )

        // Filling in the required attribute makes it ready.
        await api.post(`/vendor/products/${readyId}/attributes`, { attribute_id: requiredAttrId, values: ["Paracetamol"] }, headers)
        expect((await rowOf(readyId)).can_go_live).toBe(true)
        expect((await overview()).health.ready).toBe(1)

        const second = await api.post("/vendor/product-batch", { action: "publish", product_ids: [readyId] }, headers)
        expect(second.data).toEqual({ updated: [readyId], skipped: [] })
        expect((await rowOf(readyId)).is_live).toBe(true)

        const off = await api.post("/vendor/product-batch", { action: "unpublish", product_ids: [readyId, liveId] }, headers)
        expect(off.data.updated.sort()).toEqual([readyId, liveId].sort())
        expect((await overview()).health.live).toBe(0)
      })

      it("shows a change in the counts at once, though summaries are kept between requests", async () => {
        expect((await overview()).health).toMatchObject({ total: 3, live: 1 })
        await api.post("/vendor/product-batch", { action: "unpublish", product_ids: [liveId] }, headers)
        expect((await overview()).health).toMatchObject({ total: 3, live: 0 })
        await api.post(`/vendor/products/${liveId}`, { title: "Renamed product" }, headers)
        expect((await overview("?q=renamed")).rows.map((r) => r.id)).toEqual([liveId])
        expect((await overview("?part=rows&q=renamed")).rows.map((r) => r.id)).toEqual([liveId])
      })

      it("sets a category for several products and refuses other stores' products", async () => {
        await api.post("/vendor/product-batch", { action: "set_category", product_ids: [noPhotoId, liveId], category_id: categoryId }, headers)
        const rows = (await overview(`?category_id=${categoryId}`)).rows.map((r) => r.id).sort()
        expect(rows).toEqual([readyId, noPhotoId, liveId].sort())
        // Moving into a category with a required attribute shows it as missing.
        expect((await rowOf(liveId)).missing_required).toEqual(["attributes"])

        expect((await statusOf(api.post("/vendor/product-batch", { action: "publish", product_ids: [foreignId] }, headers))).status).toBe(404)
        expect((await statusOf(api.get(`/vendor/product-overview/${foreignId}`, headers))).status).toBe(404)
        expect((await statusOf(api.post("/vendor/product-batch", { action: "set_category", product_ids: [liveId] }, headers))).status).toBe(400)
      })

      it("keeps an attribute library of marketplace and store attributes", async () => {
        const library = async (h: Headers) => (await api.get("/vendor/attribute-library", h)).data.attributes as LibraryEntry[]
        const before = await library(headers)
        expect(before.find((a) => a.id === requiredAttrId)).toMatchObject({ source: "marketplace", is_required: true, in_categories: 1, used_by: 0 })

        const created = await api.post(
          "/vendor/attributes",
          { name: "Skin type", ui_component: "multivalue", values: ["Oily", "Dry"], product_category_ids: [otherCategoryId], is_filterable: true },
          headers
        )
        expect(created.status).toBe(201)
        const ownId = created.data.attribute.id as string
        const mine = (await library(headers)).find((a) => a.id === ownId)
        expect(mine).toMatchObject({ name: "Skin type", source: "store", in_categories: 2, used_by: 0 })
        expect((await library(otherHeaders)).some((a) => a.id === ownId)).toBe(false)

        expect([400, 409, 422]).toContain((await statusOf(api.post("/vendor/attributes", { name: "Skin type", ui_component: "multivalue", values: ["Oily"], product_category_ids: [otherCategoryId] }, headers))).status)

        await api.post(`/vendor/attributes/${ownId}`, { name: "Skin types", values: ["Oily", "Dry", "Sensitive"], is_required: true }, headers)
        const updated = (await library(headers)).find((a) => a.id === ownId)!
        expect(updated).toMatchObject({ name: "Skin types", is_required: true })
        // Now required for the skin care products.
        expect((await rowOf(noPhotoId)).missing_required).toEqual(["photo", "attributes"])

        expect((await statusOf(api.post(`/vendor/attributes/${requiredAttrId}`, { name: "Changed" }, headers))).status).toBe(400)
        expect((await statusOf(api.post(`/vendor/attributes/${ownId}`, { name: "Taken over" }, otherHeaders))).status).toBe(400)

        await api.delete(`/vendor/attributes/${ownId}`, headers)
        expect((await library(headers)).some((a) => a.id === ownId)).toBe(false)
      })
    })
  },
})
