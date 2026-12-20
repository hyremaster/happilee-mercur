import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IOrderModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Response = { status: number; data: Record<string, any> }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - mobile app API gaps", () => {
      let container: MedusaContainer
      let owner: Headers
      let other: Headers
      let sellerId: string
      let product: { id: string; variants: { id: string; title: string }[] }
      let run = 0

      const call = (method: "get" | "post", url: string, headers: Headers, body?: Record<string, unknown>) =>
        (method === "post" ? api.post(url, body ?? {}, headers) : api.get(url, headers)).catch(
          (error: { response: Response }) => error.response
        ) as Promise<Response>

      const createProduct = async (headers: Headers, title: string, skuPrefix: string) =>
        (
          await call("post", "/vendor/products", headers, {
            title,
            options: [{ title: "Size", values: ["Small", "Large"] }],
            variants: [
              {
                title: "Small",
                sku: `${skuPrefix}-S`,
                barcode: `${skuPrefix}0001`,
                options: { Size: "Small" },
                prices: [{ currency_code: "inr", amount: 100 }],
                manage_inventory: false,
              },
              {
                title: "Large",
                sku: `${skuPrefix}-L`,
                ean: `${skuPrefix}0002`,
                options: { Size: "Large" },
                prices: [{ currency_code: "inr", amount: 180 }],
                manage_inventory: false,
              },
            ],
          })
        ).data.product

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        const rbac = container.resolve<{ syncRegisteredPolicies(): Promise<void> }>(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) {
            throw error
          }
        })
        run += 1
        const first = await createSellerUser(container, { email: `gap${run}@gaps.test`, name: `Gap ${run}` })
        owner = first.headers
        sellerId = first.seller.id
        other = (await createSellerUser(container, { email: `oth${run}@gaps.test`, name: `Other ${run}` })).headers
        product = await createProduct(owner, "Tea", `TEA${run}`)
      })

      it("marks a whole product out of stock, or only listed variants", async () => {
        const all = await call("post", `/vendor/products/${product.id}/availability`, owner, { is_available: false })
        expect(all.status).toBe(200)
        expect(all.data.variants).toHaveLength(2)
        expect(all.data.variants.every((v: { is_available: boolean }) => v.is_available === false)).toBe(true)

        const small = product.variants.find((v) => v.title === "Small")!
        const one = await call("post", `/vendor/products/${product.id}/availability`, owner, {
          is_available: true,
          variant_ids: [small.id],
        })
        expect(one.data.variants).toEqual([
          expect.objectContaining({ variant_id: small.id, is_available: true, unavailable_until: null }),
        ])

        const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
          entity: "variant",
          fields: ["title", "variant_availability.is_available"],
          filters: { product_id: product.id },
        })
        const state = Object.fromEntries(
          (data as { title: string; variant_availability: { is_available: boolean } }[]).map((v) => [
            v.title,
            v.variant_availability.is_available,
          ])
        )
        expect(state).toEqual({ Small: true, Large: false })
      })

      it("refuses other stores' products and unknown variants", async () => {
        expect(
          (await call("post", `/vendor/products/${product.id}/availability`, other, { is_available: false })).status
        ).toBe(404)
        expect(
          (
            await call("post", `/vendor/products/${product.id}/availability`, owner, {
              is_available: false,
              variant_ids: ["variant_nope"],
            })
          ).status
        ).toBe(404)
      })

      it("finds the store's variants by scanned code only", async () => {
        await createProduct(other, "Coffee", `COF${run}`)

        const bySku = await call("get", `/vendor/mobile/product-lookup?code=TEA${run}-S`, owner)
        expect(bySku.status).toBe(200)
        expect(bySku.data.matches).toEqual([
          expect.objectContaining({
            matched_on: ["sku"],
            product: expect.objectContaining({ id: product.id, title: "Tea" }),
            variant: expect.objectContaining({ title: "Small", is_available: true }),
          }),
        ])
        expect((await call("get", `/vendor/mobile/product-lookup?code=TEA${run}0001`, owner)).data.matches[0].matched_on).toEqual([
          "barcode",
        ])
        expect((await call("get", `/vendor/mobile/product-lookup?code=TEA${run}0002`, owner)).data.matches[0].matched_on).toEqual([
          "ean",
        ])
        // Another store's code is not visible.
        expect((await call("get", `/vendor/mobile/product-lookup?code=COF${run}-S`, owner)).data.matches).toEqual([])
        expect((await call("get", "/vendor/mobile/product-lookup?code=", owner)).status).toBe(400)
      })

      it("returns a slim order list with view=compact", async () => {
        const [order] = await container.resolve<IOrderModuleService>(Modules.ORDER).createOrders([
          {
            currency_code: "inr",
            email: "buyer@example.com",
            shipping_address: { first_name: "Asha", last_name: "K", phone: "+91 90000 00000", city: "Kochi", address_1: "1 Example Road" },
            items: [{ title: "Tea", quantity: 2, unit_price: 100 }],
          },
        ])
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.ORDER]: { order_id: order.id },
          [MercurModules.SELLER]: { seller_id: sellerId },
        })

        const full = await call("get", "/vendor/orders", owner)
        const compact = await call("get", "/vendor/orders?view=compact", owner)
        expect(compact.status).toBe(200)
        expect(compact.data.orders).toHaveLength(1)
        const slim = compact.data.orders[0]
        expect(slim).toEqual(
          expect.objectContaining({
            id: order.id,
            display_id: expect.any(Number),
            shipping_address: expect.objectContaining({ first_name: "Asha", city: "Kochi" }),
          })
        )
        expect(slim.items[0]).toEqual({
          id: expect.any(String),
          title: "Tea",
          variant_title: null,
          thumbnail: null,
          quantity: 2,
          unit_price: 100,
        })
        expect(slim.total).toBe(200)
        expect(slim.store_status).toEqual(expect.objectContaining({ status: "order_placed" }))
        expect(slim.billing_address).toBeUndefined()
        expect(slim.email).toBeUndefined()
        expect(slim.shipping_address.address_1).toBeUndefined()
        expect(JSON.stringify(compact.data).length).toBeLessThan(JSON.stringify(full.data).length / 2)

        // Own fields win over the view.
        const own = await call("get", "/vendor/orders?view=compact&fields=id,email", owner)
        expect(own.data.orders[0].email).toBe("buyer@example.com")

        expect((await call("get", "/vendor/orders?view=tiny", owner)).status).toBe(400)
      })
    })
  },
})
