import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IInventoryService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { SellerRole } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Response = { status: number; data: Record<string, any> }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - stock numbers for branch staff", () => {
      let container: MedusaContainer
      let owner: Headers
      let staff: Headers
      let branchA: string
      let branchB: string
      let productId: string
      let itemId: string
      let run = 0

      const call = (method: "get" | "post", url: string, headers: Headers, body?: Record<string, unknown>) =>
        (method === "post" ? api.post(url, body ?? {}, headers) : api.get(url, headers)).catch(
          (error: { response: Response }) => error.response
        ) as Promise<Response>

      beforeEach(async () => {
        container = getContainer()
        const rbac = container.resolve<{ syncRegisteredPolicies(): Promise<void> }>(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) throw error
        })
        run += 1
        const seller = await createSellerUser(container, { email: `ib${run}@branch.test`, name: `Inventory Branch ${run}` })
        owner = seller.headers
        branchA = (await call("post", "/vendor/stock-locations", owner, { name: "A" })).data.stock_location.id
        branchB = (await call("post", "/vendor/stock-locations", owner, { name: "B" })).data.stock_location.id
        const product = (
          await call("post", "/vendor/products", owner, {
            status: "published",
            title: "Cough syrup",
            options: [{ title: "Size", values: ["100ml"] }],
            variants: [
              {
                title: "100ml",
                sku: `INV-${run}`,
                options: { Size: "100ml" },
                prices: [{ currency_code: "inr", amount: 90 }],
                manage_inventory: true,
              },
            ],
          })
        ).data.product
        productId = product.id
        const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
          entity: "variant",
          fields: ["inventory_items.inventory_item_id"],
          filters: { id: product.variants[0].id },
        })
        itemId = (data[0] as unknown as { inventory_items: { inventory_item_id: string }[] }).inventory_items[0].inventory_item_id
        await container.resolve<IInventoryService>(Modules.INVENTORY).createInventoryLevels([
          { inventory_item_id: itemId, location_id: branchA, stocked_quantity: 10 },
          { inventory_item_id: itemId, location_id: branchB, stocked_quantity: 25 },
        ])

        const person = await createSellerUser(container, { email: `ibs${run}@branch.test`, name: `Staff ${run}` })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: seller.seller.id, member_id: person.member.id, role_id: SellerRole.SELLER_ADMINISTRATION },
        })
        const limited = await call(
          "post",
          `/vendor/sellers/${seller.seller.id}/members/${(result as { id: string }).id}`,
          owner,
          { location_access: "selected", location_ids: [branchA] }
        )
        expect(limited.status).toBe(200)
        staff = { headers: { ...person.headers.headers, "x-seller-id": seller.seller.id } }
      })

      it("counts only their branches on the inventory list and item", async () => {
        const fields = "fields=id,stocked_quantity,reserved_quantity,*location_levels"
        const list = await call("get", `/vendor/inventory-items?${fields}`, staff)
        expect(list.status).toBe(200)
        const listed = (list.data.inventory_items as Record<string, any>[]).find((i) => i.id === itemId)!
        expect(listed.stocked_quantity).toBe(10)
        expect(listed.reserved_quantity).toBe(0)
        expect(listed.location_levels).toHaveLength(1)
        expect(listed.location_levels[0].stocked_quantity).toBe(10)

        const one = await call("get", `/vendor/inventory-items/${itemId}?fields=id,stocked_quantity,reserved_quantity`, staff)
        expect(one.data.inventory_item.stocked_quantity).toBe(10)

        const all = await call("get", `/vendor/inventory-items/${itemId}?fields=id,stocked_quantity`, owner)
        expect(all.data.inventory_item.stocked_quantity).toBe(35)
      })

      it("counts only their branches on the products list, its tabs and the product", async () => {
        const row = (res: Response) => (res.data.rows as Record<string, any>[]).find((r) => r.id === productId)!
        // The owner first, so a shared cached copy would show up here.
        expect(row(await call("get", "/vendor/product-overview", owner)).available_total).toBe(35)
        for (const query of ["", "?part=rows"]) {
          const mine = row(await call("get", `/vendor/product-overview${query}`, staff))
          expect(mine.available_total).toBe(10)
          expect(mine.stock.map((s: { location_id: string }) => s.location_id)).toEqual([branchA])
        }
        const product = (await call("get", `/vendor/product-overview/${productId}`, staff)).data.product
        expect(product.available_total).toBe(10)

        await call("post", `/vendor/inventory-items/${itemId}/location-levels/${branchA}`, staff, { stocked_quantity: 0 })
        const out = await call("get", "/vendor/product-overview?part=counts", staff)
        expect(out.data.health.views.out_of_stock).toBe(1)
        const ownerOut = await call("get", "/vendor/product-overview?part=counts", owner)
        expect(ownerOut.data.health.views.out_of_stock).toBe(0)
      })
    })
  },
})
