import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { IOrderModuleService, IRbacModuleService } from "@medusajs/types"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { MercurModules } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type ResponseData = {
  orders: { id: string }[]
  stock_locations: { id: string }[]
  stock_location: { id: string }
  role: { id: string }
  access: { location_ids: string[] }
}
type Response = { status: number; data: ResponseData }

type ProfileService = {
  createOrderExtensions(data: Record<string, unknown>[]): Promise<unknown>
  createStoreOrderStatusEvents(data: Record<string, unknown>[]): Promise<unknown>
}

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - branch-limited staff", () => {
      let container: MedusaContainer
      let sellerId: string
      let owner: Headers
      const previousMode = process.env.VENDOR_PERMISSIONS_MODE

      const call = async (
        method: "get" | "post" | "delete",
        url: string,
        headers: Headers,
        body?: Record<string, unknown>
      ): Promise<Response> => {
        const promise =
          method === "post" ? api.post(url, body ?? {}, headers) : api[method](url, headers)
        return promise.catch((error: { response: Response }) => error.response)
      }

      /** A bare order of the store, at a branch, optionally moved there from another. */
      const orderAt = async (locationId: string, movedFrom?: string) => {
        const orders = container.resolve<IOrderModuleService>(Modules.ORDER)
        const [order] = await orders.createOrders([{ currency_code: "usd", email: "buyer@example.com" }])
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        await link.create({
          [Modules.ORDER]: { order_id: order.id },
          [MercurModules.SELLER]: { seller_id: sellerId },
        })
        const profile = container.resolve<ProfileService>(MercurModules.MARKETPLACE_PROFILE)
        await profile.createOrderExtensions([
          {
            order_id: order.id,
            seller_id: sellerId,
            current_status: "order_placed",
            fulfilment_location_id: locationId,
          },
        ])
        if (movedFrom) {
          await profile.createStoreOrderStatusEvents([
            {
              order_id: order.id,
              seller_id: sellerId,
              status: "order_placed",
              note: "Moved",
              metadata: { kind: "branch_move", from_location_id: movedFrom, to_location_id: locationId },
            },
          ])
        }
        return order.id
      }

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        const rbac = container.resolve<
          IRbacModuleService & { syncRegisteredPolicies(): Promise<void> }
        >(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) {
            throw error
          }
        })
        process.env.VENDOR_PERMISSIONS_MODE = "enforce"
        const created = await createSellerUser(container, {
          email: "owner@branch.test",
          name: "Branch Store",
        })
        sellerId = created.seller.id
        owner = created.headers
      })

      afterAll(() => {
        process.env.VENDOR_PERMISSIONS_MODE = previousMode
      })

      it("shows and changes only the member's branches", async () => {
        const branchA = (await call("post", "/vendor/stock-locations", owner, { name: "Branch A" })).data
          .stock_location.id
        const branchB = (await call("post", "/vendor/stock-locations", owner, { name: "Branch B" })).data
          .stock_location.id

        const role = await call("post", "/vendor/roles", owner, {
          name: "Branch lead",
          permissions: [
            "order:read",
            "order:update",
            "location:read",
            "location:create",
            "location:update",
            "inventory:read",
            "inventory:update",
          ],
        })
        const other = await createSellerUser(container, { email: "lead@branch.test", name: "Lead" })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: other.member.id, role_id: role.data.role.id },
        })
        const lead: Headers = { headers: { ...other.headers.headers, "x-seller-id": sellerId } }
        const limit = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${(result as { id: string }).id}`,
          owner,
          { location_access: "selected", location_ids: [branchA] }
        )
        expect(limit.status).toBe(200)

        const atA = await orderAt(branchA)
        const atB = await orderAt(branchB)
        const movedAway = await orderAt(branchB, branchA)

        const list = await call("get", "/vendor/orders", lead)
        expect(list.status).toBe(200)
        const ids = list.data.orders.map((order) => order.id)
        expect(ids).toEqual(expect.arrayContaining([atA, movedAway]))
        expect(ids).not.toContain(atB)

        const ownerList = await call("get", "/vendor/orders", owner)
        expect(ownerList.data.orders.map((order) => order.id)).toContain(atB)

        expect((await call("get", `/vendor/orders/${atB}`, lead)).status).toBe(404)
        expect((await call("get", `/vendor/orders/${atA}`, lead)).status).toBe(200)
        expect((await call("get", `/vendor/orders/${movedAway}`, lead)).status).toBe(200)
        expect((await call("post", `/vendor/orders/${movedAway}/complete`, lead)).status).toBe(404)

        const locations = await call("get", "/vendor/stock-locations", lead)
        expect(locations.data.stock_locations.map((location) => location.id)).toEqual([branchA])
        expect((await call("get", `/vendor/stock-locations/${branchB}`, lead)).status).toBe(404)
        expect((await call("post", "/vendor/stock-locations", lead, { name: "New" })).status).toBe(403)

        const otherBranchBody = await call(
          "post",
          "/vendor/inventory-items/location-levels/batch",
          lead,
          { create: [{ inventory_item_id: "iitem_x", location_id: branchB }] }
        )
        expect(otherBranchBody.status).toBe(404)
      })
    })
  },
})
