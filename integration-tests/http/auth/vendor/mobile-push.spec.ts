process.env.PUSH_PROVIDER = "fake"

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IOrderModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { fakePushOutbox } from "@mercurjs/core/modules/member-session"
import { MercurModules, SellerRole } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type ResponseData = {
  token: string
  access_token: string
  session_id: string
  stock_location: { id: string }
  notification_settings: { new_orders: boolean; order_updates: boolean; timezone: string }
}
type Response = { status: number; data: ResponseData }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - mobile push notifications", () => {
      let container: MedusaContainer
      let sellerId: string
      let ownerHeaders: Record<string, string>
      let run = 0

      const call = async (
        method: "get" | "post" | "delete",
        url: string,
        headers: Record<string, string>,
        body?: Record<string, unknown>
      ): Promise<Response> => {
        const config = { headers }
        const promise =
          method === "post" ? api.post(url, body ?? {}, config) : api[method](url, config)
        return promise.catch((error: { response: Response }) => error.response)
      }

      /** Sign in as `email`, start a device session, register `pushToken`. */
      const device = async (email: string, pushToken: string) => {
        const signIn = await call("post", "/auth/member/emailpass", {}, { email, password: "somepassword" })
        const session = await call("post", "/vendor/mobile/sessions", {
          authorization: `Bearer ${signIn.data.token}`,
        })
        const headers = { authorization: `Bearer ${session.data.access_token}`, "x-seller-id": sellerId }
        const registered = await call("post", "/vendor/mobile/sessions/current/push-token", headers, {
          token: pushToken,
        })
        expect(registered.status).toBe(200)
        return { headers, sessionId: session.data.session_id }
      }

      const staff = async (email: string, role: SellerRole, locationIds?: string[]) => {
        const other = await createSellerUser(container, { email, name: `Other ${email}` })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: other.member.id, role_id: role },
        })
        if (locationIds) {
          const limit = await call(
            "post",
            `/vendor/sellers/${sellerId}/members/${(result as { id: string }).id}`,
            ownerHeaders,
            { location_access: "selected", location_ids: locationIds }
          )
          expect(limit.status).toBe(200)
        }
      }

      const orderAt = async (locationId: string) => {
        const [order] = await container
          .resolve<IOrderModuleService>(Modules.ORDER)
          .createOrders([{ currency_code: "inr", email: "buyer@example.com" }])
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.ORDER]: { order_id: order.id },
          [MercurModules.SELLER]: { seller_id: sellerId },
        })
        await container
          .resolve<{ createOrderExtensions(d: Record<string, unknown>[]): Promise<unknown> }>(
            MercurModules.MARKETPLACE_PROFILE
          )
          .createOrderExtensions([
            {
              order_id: order.id,
              seller_id: sellerId,
              current_status: "order_placed",
              fulfilment_location_id: locationId,
            },
          ])
        return order.id
      }

      const emit = (name: string, data: Record<string, unknown>) =>
        container.resolve(Modules.EVENT_BUS).emit({ name, data })

      /** Tokens pushed for an order, once the subscriber has run. */
      const pushedFor = async (orderId: string, type: string) => {
        for (let i = 0; i < 50; i++) {
          const hits = fakePushOutbox.filter((m) => m.data.order_id === orderId && m.data.type === type)
          if (hits.length) {
            await new Promise((resolve) => setTimeout(resolve, 200))
            return fakePushOutbox
              .filter((m) => m.data.order_id === orderId && m.data.type === type)
              .map((m) => m.token)
              .sort()
          }
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        return []
      }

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
        fakePushOutbox.length = 0
        const owner = await createSellerUser(container, { email: `owner${run}@push.test`, name: `Push ${run}` })
        sellerId = owner.seller.id
        ownerHeaders = owner.headers.headers
      })

      it("pushes a new order to the people who work on it", async () => {
        const branchA = (await call("post", "/vendor/stock-locations", ownerHeaders, { name: "A" })).data
          .stock_location.id
        const branchB = (await call("post", "/vendor/stock-locations", ownerHeaders, { name: "B" })).data
          .stock_location.id
        await staff(`a${run}@push.test`, SellerRole.ORDER_MANAGEMENT, [branchA])
        await staff(`b${run}@push.test`, SellerRole.ORDER_MANAGEMENT, [branchB])
        await staff(`inv${run}@push.test`, SellerRole.INVENTORY_MANAGEMENT)

        await device(`owner${run}@push.test`, "token-owner-000000000000")
        await device(`a${run}@push.test`, "token-branch-a-0000000000")
        await device(`b${run}@push.test`, "token-branch-b-0000000000")
        await device(`inv${run}@push.test`, "token-inventory-000000000")

        const orderId = await orderAt(branchA)
        await emit("order.placed", { id: orderId })

        expect(await pushedFor(orderId, "order.placed")).toEqual([
          "token-branch-a-0000000000",
          "token-owner-000000000000",
        ])
        const message = fakePushOutbox.find((m) => m.data.order_id === orderId)
        expect(message?.title).toMatch(/^New order #\d+$/)
        expect(message?.data.seller_id).toBe(sellerId)
      })

      it("respects settings, skips who cancelled, and drops dead tokens", async () => {
        const branch = (await call("post", "/vendor/stock-locations", ownerHeaders, { name: "Main" })).data
          .stock_location.id
        await staff(`s${run}@push.test`, SellerRole.ORDER_MANAGEMENT)
        const owner = await device(`owner${run}@push.test`, "token-owner-111111111111")
        const helper = await device(`s${run}@push.test`, "dead-token-helper-0000000")

        const defaults = await call("get", "/vendor/mobile/notification-settings", owner.headers)
        expect(defaults.data.notification_settings).toEqual(
          expect.objectContaining({ new_orders: true, order_updates: true, timezone: "Asia/Kolkata" })
        )
        const halfQuiet = await call("post", "/vendor/mobile/notification-settings", owner.headers, {
          quiet_hours_start: "22:00",
        })
        expect(halfQuiet.status).toBe(400)
        const off = await call("post", "/vendor/mobile/notification-settings", owner.headers, {
          new_orders: false,
        })
        expect(off.data.notification_settings.new_orders).toBe(false)

        const first = await orderAt(branch)
        await emit("order.placed", { id: first })
        expect(await pushedFor(first, "order.placed")).toEqual(["dead-token-helper-0000000"])

        // The helper's token was reported dead: it is cleared.
        const [helperSession] = await container
          .resolve<{ listMemberDeviceSessions(f: Record<string, unknown>): Promise<{ push_token: string | null }[]> }>(
            MercurModules.MEMBER_SESSION
          )
          .listMemberDeviceSessions({ id: helper.sessionId })
        expect(helperSession.push_token).toBeNull()

        // Order updates are still on for the owner; the member who cancelled isn't told.
        const { data: members } = await container
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({ entity: "member", fields: ["id"], filters: { email: `s${run}@push.test` } })
        await emit("order.store_status.updated", {
          order_id: first,
          seller_id: sellerId,
          status: "cancelled",
          changed_by: members[0].id,
        })
        expect(await pushedFor(first, "order.cancelled")).toEqual(["token-owner-111111111111"])
      })

      it("only takes push tokens from device sessions", async () => {
        const signIn = await call("post", "/auth/member/emailpass", {}, {
          email: `owner${run}@push.test`,
          password: "somepassword",
        })
        const res = await call(
          "post",
          "/vendor/mobile/sessions/current/push-token",
          { authorization: `Bearer ${signIn.data.token}` },
          { token: "token-plain-login-0000000" }
        )
        expect(res.status).toBe(400)
      })
    })
  },
})
