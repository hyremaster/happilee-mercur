import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IOrderModuleService, IRbacModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { addSellerMemberWorkflow, updateSellersWorkflow } from "@mercurjs/core/workflows"
import { MercurModules } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Response = { status: number; data: Record<string, any> }
type ProfileService = {
  createOrderExtensions(data: Record<string, unknown>[]): Promise<unknown>
}

const DAY = 86_400_000

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - mobile order history, order numbers and profile", () => {
      let container: MedusaContainer
      let owner: Headers
      let sellerId: string
      const previousMode = process.env.VENDOR_PERMISSIONS_MODE

      const call = (method: "get" | "post", url: string, headers: Headers, body?: Record<string, unknown>) =>
        (method === "post" ? api.post(url, body ?? {}, headers) : api.get(url, headers)).catch(
          (error: { response: Response }) => error.response
        ) as Promise<Response>

      const branch = async (name: string): Promise<string> =>
        (await call("post", "/vendor/stock-locations", owner, { name })).data.stock_location.id

      /** An order of the store at a branch, in a store status, placed `daysAgo` days ago. */
      const order = async (status: string, locationId: string, daysAgo = 0, store = sellerId): Promise<string> => {
        const [created] = await container
          .resolve<IOrderModuleService>(Modules.ORDER)
          .createOrders([{ currency_code: "inr", email: "buyer@example.com" }])
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.ORDER]: { order_id: created.id },
          [MercurModules.SELLER]: { seller_id: store },
        })
        await container.resolve<ProfileService>(MercurModules.MARKETPLACE_PROFILE).createOrderExtensions([
          { order_id: created.id, seller_id: store, current_status: status, fulfilment_location_id: locationId },
        ])
        if (daysAgo) {
          await container
            .resolve(ContainerRegistrationKeys.PG_CONNECTION)
            .raw(`update "order" set created_at = :at where id = :id`, {
              at: new Date(Date.now() - daysAgo * DAY),
              id: created.id,
            })
        }
        return created.id
      }

      /** Someone in the store limited to one branch. */
      const branchStaff = async (locationId: string, permissions: string[]): Promise<Headers> => {
        const role = await call("post", "/vendor/roles", owner, { name: "Counter staff", permissions })
        const person = await createSellerUser(container, { email: "staff@history.test", name: "Staff Own Store" })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: person.member.id, role_id: role.data.role.id },
        })
        await call("post", `/vendor/sellers/${sellerId}/members/${(result as { id: string }).id}`, owner, {
          location_access: "selected",
          location_ids: [locationId],
        })
        return { headers: { ...person.headers.headers, "x-seller-id": sellerId } }
      }

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        const rbac = container.resolve<IRbacModuleService & { syncRegisteredPolicies(): Promise<void> }>(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) {
            throw error
          }
        })
        process.env.VENDOR_PERMISSIONS_MODE = "enforce"
        const created = await createSellerUser(container, { email: "owner@history.test", name: "History Store" })
        owner = created.headers
        sellerId = created.seller.id
      })

      afterAll(() => {
        process.env.VENDOR_PERMISSIONS_MODE = previousMode
      })

      it("lists delivered and cancelled orders together as history", async () => {
        const a = await branch("Branch A")
        const b = await branch("Branch B")
        const delivered = await order("delivered", a, 2)
        const cancelled = await order("cancelled", b, 1)
        await order("order_placed", a)
        await order("out_for_delivery", a)

        const history = await call("get", "/vendor/orders?view=compact&status_group=history", owner)
        expect(history.status).toBe(200)
        expect(history.data.orders.map((o: { id: string }) => o.id)).toEqual([cancelled, delivered])
        expect(history.data.count).toBe(2)
        expect(history.data.orders.map((o: { store_status: { status: string } }) => o.store_status.status)).toEqual([
          "cancelled",
          "delivered",
        ])

        const second = await call("get", "/vendor/orders?view=compact&status_group=history&limit=1&offset=1", owner)
        expect(second.data.orders.map((o: { id: string }) => o.id)).toEqual([delivered])
        expect(second.data.count).toBe(2)

        // Dates take the other path through the list, with the same meaning.
        const since = encodeURIComponent(new Date(Date.now() - 1.5 * DAY).toISOString())
        const recent = await call("get", `/vendor/orders?view=compact&status_group=history&created_at[$gte]=${since}`, owner)
        expect(recent.data.orders.map((o: { id: string }) => o.id)).toEqual([cancelled])

        const atA = await call("get", `/vendor/orders?view=compact&status_group=history&stock_location_id=${a}`, owner)
        expect(atA.data.orders.map((o: { id: string }) => o.id)).toEqual([delivered])

        const staff = await branchStaff(b, ["order:read"])
        const own = await call("get", "/vendor/orders?view=compact&status_group=history", staff)
        expect(own.data.orders.map((o: { id: string }) => o.id)).toEqual([cancelled])
      })

      it("counts today's orders and all orders", async () => {
        const a = await branch("Branch A")
        const b = await branch("Branch B")
        await order("order_placed", a)
        await order("preparing", a)
        await order("cancelled", b)
        await order("delivered", a, 3)
        await order("delivered", b, 40)
        const stranger = await createSellerUser(container, { email: "other@history.test", name: "Other Store" })
        await order("order_placed", a, 0, stranger.seller.id)

        const all = await call("get", "/vendor/mobile/order-summary", owner)
        expect(all.status).toBe(200)
        expect(all.data.order_summary).toEqual({
          today: { total: 3, pending: 1, in_progress: 1, completed: 0, canceled: 1 },
          all_time: { total: 5, pending: 1, in_progress: 1, completed: 2, canceled: 1 },
          today_starts_at: expect.stringMatching(/T18:30:00\.000Z$/),
          timezone: "Asia/Kolkata",
        })

        const atB = await call("get", `/vendor/mobile/order-summary?stock_location_id=${b}`, owner)
        expect(atB.data.order_summary.today.total).toBe(1)
        expect(atB.data.order_summary.all_time.total).toBe(2)

        const staff = await branchStaff(a, ["order:read"])
        const own = await call("get", "/vendor/mobile/order-summary", staff)
        expect(own.data.order_summary.today.total).toBe(2)
        expect(own.data.order_summary.all_time.total).toBe(3)

        const empty = await call("get", "/vendor/mobile/order-summary", stranger.headers)
        expect(empty.data.order_summary.all_time).toEqual({
          total: 1,
          pending: 1,
          in_progress: 0,
          completed: 0,
          canceled: 0,
        })
      })

      it("gives the profile screen only what it shows", async () => {
        const a = await branch("Branch A")
        await branch("Branch B")
        await updateSellersWorkflow(container).run({
          input: { selector: { id: sellerId }, update: { phone: "+91 90000 00000" } },
        })
        await call("post", `/vendor/sellers/${sellerId}/professional-details`, owner, {
          corporate_name: "History Stores Private Limited",
          tax_id: "TAX-SECRET",
        })

        const mine = await call("get", "/vendor/mobile/profile", owner)
        expect(mine.status).toBe(200)
        expect(mine.data.profile).toEqual({
          id: expect.any(String),
          name: null,
          email: "owner@history.test",
          role: expect.any(String),
          is_owner: expect.any(Boolean),
          store: {
            id: sellerId,
            name: "History Store",
            organisation_name: "History Stores Private Limited",
            email: "owner@history.test",
            phone: "+91 90000 00000",
            logo: null,
          },
          all_branches: true,
          branches: [
            { id: a, name: "Branch A" },
            { id: expect.any(String), name: "Branch B" },
          ],
        })
        expect(JSON.stringify(mine.data)).not.toContain("TAX-SECRET")

        // Any member may open it, whatever their role allows, and sees only their branches.
        const staff = await branchStaff(a, ["product:read"])
        const theirs = await call("get", "/vendor/mobile/profile", staff)
        expect(theirs.status).toBe(200)
        expect(theirs.data.profile).toEqual(
          expect.objectContaining({
            email: "staff@history.test",
            role: "Counter staff",
            is_owner: false,
            all_branches: false,
            branches: [{ id: a, name: "Branch A" }],
          })
        )
        expect((await call("get", "/vendor/mobile/order-summary", staff)).status).toBe(403)
      })
    })
  },
})
