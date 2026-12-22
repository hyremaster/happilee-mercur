import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ISalesChannelModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MercurModules, SellerStatus } from "@mercurjs/types"
import { createSellerUser } from "../../../helpers/create-seller-user"
import {
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../helpers/create-admin-user"

jest.setTimeout(120000)

type Listed = {
  products: {
    id: string
    title: string
    variants: { id: string; calculated_price: { calculated_amount: number } }[]
  }[]
  count: number
  offset: number
  limit: number
}

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Store - seller products list paging and freshness", () => {
      let container: MedusaContainer
      let sellerId: string
      let sellerHeaders: { headers: Record<string, string> }
      let storeHeaders: { headers: Record<string, string> }
      let salesChannelId: string
      let published: string[]
      let draftId: string

      const createProduct = async (title: string, amount: number, status = "published") => {
        const res = await api.post(
          `/vendor/products`,
          {
            status,
            title,
            options: [{ title: "Size", values: ["One"] }],
            variants: [
              {
                title: "One",
                options: { Size: "One" },
                prices: [{ currency_code: "inr", amount }],
                manage_inventory: false,
              },
            ],
            sales_channels: [{ id: salesChannelId }],
          },
          sellerHeaders
        )
        return res.data.product.id as string
      }

      const list = async (query = "") => {
        const res = await api.get(`/store/sellers/${sellerId}/products?${query}`, storeHeaders)
        return res.data as Listed
      }
      const ids = (data: Listed) => data.products.map((p) => p.id)

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        const seller = await createSellerUser(container, {
          email: "paging@test.com",
          name: "Paging Seller",
        })
        sellerId = seller.seller.id
        sellerHeaders = seller.headers
        await container
          .resolve<{
            updateSellers(data: { id: string; status: SellerStatus }): Promise<unknown>
          }>(MercurModules.SELLER)
          .updateSellers({ id: sellerId, status: SellerStatus.OPEN })

        const salesChannel = await container
          .resolve<ISalesChannelModuleService>(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Paging Store" })
        salesChannelId = salesChannel.id
        const apiKey = await generatePublishableKey(container)
        storeHeaders = generateStoreHeaders({ publishableKey: apiKey })
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.API_KEY]: { publishable_key_id: apiKey.id },
          [Modules.SALES_CHANNEL]: { sales_channel_id: salesChannel.id },
        })

        published = []
        for (const [i, amount] of [500, 100, 300, 200, 400].entries()) {
          published.push(await createProduct(`Item ${i}`, amount))
        }
        draftId = await createProduct("Hidden draft", 50, "draft")
      })

      it("pages through every published product once and never counts drafts", async () => {
        const pages = [
          await list("limit=2"),
          await list("limit=2&offset=2"),
          await list("limit=2&offset=4"),
        ]
        expect(pages.map((p) => p.count)).toEqual([5, 5, 5])
        expect(pages.flatMap(ids)).toEqual([...published].sort())
        expect(pages.flatMap(ids)).not.toContain(draftId)
      })

      it("still answers the total past the last page", async () => {
        expect(await list("limit=2&offset=50")).toEqual({
          products: [],
          count: 5,
          offset: 50,
          limit: 2,
        })
      })

      it("keeps the listing order when only a price range is set", async () => {
        const all = await list("min_price=200&max_price=400")
        const expected = [published[2], published[3], published[4]].sort()
        expect(all.count).toBe(3)
        expect(ids(all)).toEqual(expected)
        const paged = [
          ...ids(await list("min_price=200&max_price=400&limit=2")),
          ...ids(await list("min_price=200&max_price=400&limit=2&offset=2")),
        ]
        expect(paged).toEqual(expected)
      })

      it("sorts and pages by price", async () => {
        const cheapest = await list("sort=price_asc&limit=2")
        expect(ids(cheapest)).toEqual([published[1], published[3]])
        expect(ids(await list("sort=price_asc&limit=2&offset=2"))).toEqual([
          published[2],
          published[4],
        ])
        expect(cheapest.count).toBe(5)
      })

      it("searches text within the store and combines it with a price range", async () => {
        expect(ids(await list("q=Item%203"))).toEqual([published[3]])
        expect((await list("q=Hidden")).count).toBe(0)
        expect((await list("q=Item&max_price=200")).count).toBe(2)
      })

      it("shows a price change on the next request", async () => {
        const before = await list("sort=price_asc&limit=1")
        expect(before.products[0].variants[0].calculated_price.calculated_amount).toBe(100)

        await api.post(
          `/vendor/products/${published[1]}/variants/${before.products[0].variants[0].id}`,
          { prices: [{ currency_code: "inr", amount: 150 }] },
          sellerHeaders
        )
        const after = await list("sort=price_asc&limit=1")
        expect(after.products[0].variants[0].calculated_price.calculated_amount).toBe(150)
      })

      it("drops an unpublished product and adds a new one on the next request", async () => {
        expect((await list()).count).toBe(5)

        await api.post(`/vendor/products/${published[0]}`, { status: "draft" }, sellerHeaders)
        const without = await list()
        expect(without.count).toBe(4)
        expect(ids(without)).not.toContain(published[0])

        const added = await createProduct("New item", 10)
        expect(ids(await list())).toContain(added)
      })
    })
  },
})
