import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IInventoryService, ISalesChannelModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { availableUnitsByBranch } from "@mercurjs/core/workflows/routing/utils/resolve-fulfilment-location"
import { MercurModules, SellerRole, SellerStatus } from "@mercurjs/types"

import { generatePublishableKey, generateStoreHeaders } from "../../../helpers/create-admin-user"
import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Response = { status: number; data: Record<string, any> }
type Variant = { id: string; title: string; availability?: { state: string }; variant_availability?: { is_available: boolean } | null }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - product availability per branch", () => {
      let container: MedusaContainer
      let sellerId: string
      let owner: Headers
      let store: Headers
      let branchA: string
      let branchB: string
      let product: { id: string; variants: Variant[] }
      let run = 0

      const call = (method: "get" | "post", url: string, headers: Headers, body?: Record<string, unknown>) =>
        (method === "post" ? api.post(url, body ?? {}, headers) : api.get(url, headers)).catch(
          (error: { response: Response }) => error.response
        ) as Promise<Response>

      const listedAt = async (locationId: string) => {
        const res = await call("get", `/store/sellers/${sellerId}/products?location_id=${locationId}`, store)
        expect(res.status).toBe(200)
        return (res.data.products as { id: string; variants: Variant[] }[]).find((p) => p.id === product.id)!.variants
      }

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        const rbac = container.resolve<{ syncRegisteredPolicies(): Promise<void> }>(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) throw error
        })
        run += 1
        const seller = await createSellerUser(container, { email: `bs${run}@branch.test`, name: `Branch Switch ${run}` })
        sellerId = seller.seller.id
        owner = seller.headers
        await container
          .resolve<{ updateSellers(d: { id: string; status: SellerStatus }): Promise<unknown> }>(MercurModules.SELLER)
          .updateSellers({ id: sellerId, status: SellerStatus.OPEN })
        branchA = (await call("post", "/vendor/stock-locations", owner, { name: "A" })).data.stock_location.id
        branchB = (await call("post", "/vendor/stock-locations", owner, { name: "B" })).data.stock_location.id

        const channel = await container
          .resolve<ISalesChannelModuleService>(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: `Channel ${run}` })
        const key = await generatePublishableKey(container)
        store = generateStoreHeaders({ publishableKey: key })
        await container.resolve(ContainerRegistrationKeys.LINK).create([
          { [Modules.API_KEY]: { publishable_key_id: key.id }, [Modules.SALES_CHANNEL]: { sales_channel_id: channel.id } },
          { [Modules.SALES_CHANNEL]: { sales_channel_id: channel.id }, [Modules.STOCK_LOCATION]: { stock_location_id: branchA } },
          { [Modules.SALES_CHANNEL]: { sales_channel_id: channel.id }, [Modules.STOCK_LOCATION]: { stock_location_id: branchB } },
        ])

        product = (
          await call("post", "/vendor/products", owner, {
            status: "published",
            title: "Cough syrup",
            options: [{ title: "Size", values: ["100ml", "200ml"] }],
            variants: ["100ml", "200ml"].map((title) => ({
              title,
              sku: `SYR-${run}-${title}`,
              options: { Size: title },
              prices: [{ currency_code: "inr", amount: 90 }],
              manage_inventory: true,
            })),
            sales_channels: [{ id: channel.id }],
          })
        ).data.product

        const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)
        for (const variant of product.variants) {
          const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
            entity: "variant",
            fields: ["inventory_items.inventory_item_id"],
            filters: { id: variant.id },
          })
          const itemId = (data[0] as unknown as { inventory_items: { inventory_item_id: string }[] }).inventory_items[0]
            .inventory_item_id
          await inventory.createInventoryLevels([
            { inventory_item_id: itemId, location_id: branchA, stocked_quantity: 10 },
            { inventory_item_id: itemId, location_id: branchB, stocked_quantity: 10 },
          ])
        }
      })

      it("switches a product off at one branch only, and back on", async () => {
        const off = await call("post", `/vendor/products/${product.id}/availability`, owner, {
          is_available: false,
          location_ids: [branchA],
        })
        expect(off.status).toBe(200)
        expect(off.data.location_ids).toEqual([branchA])

        for (const v of await listedAt(branchA)) {
          expect(v.variant_availability?.is_available).toBe(false)
          expect(v.availability).toEqual({ state: "out_of_stock" })
        }
        for (const v of await listedAt(branchB)) {
          expect(v.variant_availability?.is_available ?? true).toBe(true)
          expect(v.availability).toEqual({ state: "in_stock" })
        }

        // Routing and cart checks see none at A.
        const units = await availableUnitsByBranch(container, [product.variants[0].id], [branchA, branchB])
        expect(units.get(product.variants[0].id)?.get(branchA)).toBe(0)
        expect(units.get(product.variants[0].id)?.get(branchB)).toBe(10)

        const state = await call("get", `/vendor/products/${product.id}/availability`, owner)
        expect(state.status).toBe(200)
        for (const v of state.data.variants) {
          expect(v.is_available).toBe(true)
          const byBranch = Object.fromEntries(v.branches.map((b: { location_id: string; is_available: boolean }) => [b.location_id, b.is_available]))
          expect(byBranch).toEqual({ [branchA]: false, [branchB]: true })
        }

        const on = await call("post", `/vendor/products/${product.id}/availability`, owner, {
          is_available: true,
          location_ids: [branchA],
        })
        expect(on.status).toBe(200)
        for (const v of await listedAt(branchA)) {
          expect(v.availability).toEqual({ state: "in_stock" })
        }
      })

      it("switches one variant off until a time; a past time counts as on", async () => {
        const [small, large] = product.variants
        const res = await call("post", `/vendor/products/${product.id}/variants/${small.id}/availability`, owner, {
          is_available: false,
          unavailable_until: new Date(Date.now() + 3600_000).toISOString(),
          location_ids: [branchB],
        })
        expect(res.status).toBe(200)
        let atB = await listedAt(branchB)
        expect(atB.find((v) => v.id === small.id)?.variant_availability?.is_available).toBe(false)
        expect(atB.find((v) => v.id === large.id)?.availability).toEqual({ state: "in_stock" })

        await container
          .resolve<{ listVariantLocationAvailabilities(f: Record<string, unknown>): Promise<{ id: string }[]>; updateVariantLocationAvailabilities(d: Record<string, unknown>): Promise<unknown> }>(MercurModules.VARIANT_AVAILABILITY)
          .listVariantLocationAvailabilities({ variant_id: small.id })
          .then(async ([row]) =>
            container
              .resolve<{ updateVariantLocationAvailabilities(d: Record<string, unknown>): Promise<unknown> }>(MercurModules.VARIANT_AVAILABILITY)
              .updateVariantLocationAvailabilities({ id: row.id, unavailable_until: new Date(Date.now() - 1000) })
          )
        atB = await listedAt(branchB)
        expect(atB.find((v) => v.id === small.id)?.availability).toEqual({ state: "in_stock" })
      })

      it("shows the branch state on a scan", async () => {
        await call("post", `/vendor/products/${product.id}/availability`, owner, { is_available: false, location_ids: [branchA] })
        const atA = await call("get", `/vendor/mobile/product-lookup?code=SYR-${run}-100ml&stock_location_id=${branchA}`, owner)
        expect(atA.data.matches[0].branch).toEqual({ location_id: branchA, switched_off: true, is_available: false })
        const atB = await call("get", `/vendor/mobile/product-lookup?code=SYR-${run}-100ml&stock_location_id=${branchB}`, owner)
        expect(atB.data.matches[0].branch).toEqual({ location_id: branchB, switched_off: false, is_available: true })
      })

      it("keeps branch staff to their own branches", async () => {
        const staff = await createSellerUser(container, { email: `bss${run}@branch.test`, name: `Staff ${run}` })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: staff.member.id, role_id: SellerRole.SELLER_ADMINISTRATION },
        })
        const limited = await call("post", `/vendor/sellers/${sellerId}/members/${(result as { id: string }).id}`, owner, {
          location_access: "selected",
          location_ids: [branchA],
        })
        expect(limited.status).toBe(200)
        const headers = { headers: { ...staff.headers.headers, "x-seller-id": sellerId } }

        const storeWide = await call("post", `/vendor/products/${product.id}/availability`, headers, { is_available: false })
        expect(storeWide.status).toBe(403)
        const otherBranch = await call("post", `/vendor/products/${product.id}/availability`, headers, {
          is_available: false,
          location_ids: [branchB],
        })
        // Other branches look like they don't exist (branch isolation).
        expect(otherBranch.status).toBe(404)
        const own = await call("post", `/vendor/products/${product.id}/availability`, headers, {
          is_available: false,
          location_ids: [branchA],
        })
        expect(own.status).toBe(200)

        expect((await call("get", `/vendor/products?stock_location_id=${branchB}&fields=id`, headers)).status).toBe(404)
        expect((await call("get", `/vendor/products?stock_location_id=${branchA}&fields=id`, headers)).status).toBe(200)

        const state = await call("get", `/vendor/products/${product.id}/availability`, headers)
        expect(state.data.variants[0].branches.map((b: { location_id: string }) => b.location_id)).toEqual([branchA])

        const notOurs = await call("post", `/vendor/products/${product.id}/availability`, owner, {
          is_available: false,
          location_ids: ["sloc_not_here"],
        })
        expect(notOurs.status).toBe(404)
      })

      it("shows each variant's switch for one branch on the product list", async () => {
        const [small] = product.variants
        await call("post", `/vendor/products/${product.id}/variants/${small.id}/availability`, owner, {
          is_available: false,
          location_ids: [branchA],
        })
        const list = (q: string, headers = owner) => call("get", `/vendor/products?id[]=${product.id}&${q}`, headers)

        const atA = await list(`stock_location_id=${branchA}&fields=id,title,variants.id,variants.title`)
        expect(atA.status).toBe(200)
        const variants = atA.data.products[0].variants as { id: string; branch: Record<string, unknown> }[]
        expect(variants.find((v) => v.id === small.id)?.branch).toEqual({ location_id: branchA, is_available: false, on_sale: false })
        expect(variants.find((v) => v.id !== small.id)?.branch).toEqual({ location_id: branchA, is_available: true, on_sale: true })

        const atB = await list(`stock_location_id=${branchB}&fields=id,variants.id`)
        expect(atB.data.products[0].variants.every((v: { branch: { on_sale: boolean } }) => v.branch.on_sale)).toBe(true)

        // Store-wide off: on at the branch, but not on sale.
        await call("post", `/vendor/products/${product.id}/availability`, owner, { is_available: false })
        const storeOff = await list(`stock_location_id=${branchB}&fields=id,variants.id`)
        expect(storeOff.data.products[0].variants[0].branch).toEqual(expect.objectContaining({ is_available: true, on_sale: false }))
        await call("post", `/vendor/products/${product.id}/availability`, owner, { is_available: true })

        // Without the branch: unchanged list, still filterable by q.
        const plain = await list("fields=id,variants.id&q=Cough")
        expect(plain.status).toBe(200)
        expect(plain.data.products[0].variants[0].branch).toBeUndefined()

        expect((await list("stock_location_id=sloc_not_here&fields=id")).status).toBe(404)
      })

      it("still switches store-wide for all-branch staff", async () => {
        const res = await call("post", `/vendor/products/${product.id}/availability`, owner, { is_available: false })
        expect(res.status).toBe(200)
        expect(res.data.location_ids).toBeNull()
        for (const v of await listedAt(branchB)) {
          expect(v.variant_availability?.is_available).toBe(false)
        }
        await call("post", `/vendor/products/${product.id}/availability`, owner, { is_available: true })
      })
    })
  },
})
