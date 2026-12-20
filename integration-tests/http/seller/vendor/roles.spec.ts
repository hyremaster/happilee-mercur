import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { IRbacModuleService } from "@medusajs/types"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { MercurModules, SellerRole } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type RoleBody = { id: string; name: string; is_system: boolean; permissions: string[] }
type ResponseData = {
  role: RoleBody
  roles: RoleBody[]
  access: { permissions: string[]; role_id: string; location_access: string; location_ids: string[] }
  stock_location: { id: string }
  member_invite: { id: string; token: string; location_ids: string[] }
  token: string
  renewed?: boolean
  seller_members: { id: string; location_access: string; location_ids: string[] | null }[]
}
type Response = { status: number; data: ResponseData }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - custom roles, member access and branch access", () => {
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

      /** Someone else, added to the owner's store with a role. */
      const staff = async (email: string, role: string) => {
        const other = await createSellerUser(container, { email, name: `Other ${email}` })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: other.member.id, role_id: role },
        })
        return {
          headers: { headers: { ...other.headers.headers, "x-seller-id": sellerId } },
          sellerMemberId: (result as { id: string }).id,
        }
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
          email: "owner@roles.test",
          name: "Roles Store",
        })
        sellerId = created.seller.id
        owner = created.headers
      })

      afterAll(() => {
        process.env.VENDOR_PERMISSIONS_MODE = previousMode
      })

      it("creates a store role, lists it, and lets its members do only that", async () => {
        const created = await call("post", "/vendor/roles", owner, {
          name: "Packer",
          description: "Packs orders",
          permissions: ["order:fulfill"],
        })
        expect(created.status).toBe(201)
        expect(created.data.role.is_system).toBe(false)
        expect(created.data.role.permissions).toEqual(["order:read", "order:fulfill"])

        const duplicate = await call("post", "/vendor/roles", owner, {
          name: "packer",
          permissions: ["order:read"],
        })
        expect(duplicate.status).toBeGreaterThanOrEqual(400)

        const list = await call("get", "/vendor/roles", owner)
        const names = list.data.roles.map((role) => role.name)
        expect(names).toContain("Packer")
        expect(names).toContain("Seller Administration")

        const packer = await staff("packer@roles.test", SellerRole.SUPPORT)
        const assign = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${packer.sellerMemberId}`,
          owner,
          { role_id: created.data.role.id }
        )
        expect(assign.status).toBe(200)

        expect((await call("get", "/vendor/orders", packer.headers)).status).toBe(200)
        expect((await call("get", "/vendor/customers", packer.headers)).status).toBe(403)

        const me = await call("get", "/vendor/members/me", packer.headers)
        expect(me.data.access.permissions).toEqual(["order:read", "order:fulfill"])
        expect(me.data.access.location_access).toBe("all")
      })

      it("stops a non-owner giving permissions or roles they don't have", async () => {
        const managerRole = await call("post", "/vendor/roles", owner, {
          name: "Manager",
          permissions: ["seller_member:update", "seller_member:create", "order:read"],
        })
        const manager = await staff("manager@roles.test", managerRole.data.role.id)

        const tooMuch = await call("post", "/vendor/roles", manager.headers, {
          name: "Refunder",
          permissions: ["order:refund"],
        })
        expect(tooMuch.status).toBeGreaterThanOrEqual(400)

        const fine = await call("post", "/vendor/roles", manager.headers, {
          name: "Viewer",
          permissions: ["order:read"],
        })
        expect(fine.status).toBe(201)

        const colleague = await staff("colleague@roles.test", fine.data.role.id)
        const promote = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${colleague.sellerMemberId}`,
          manager.headers,
          { role_id: SellerRole.SELLER_ADMINISTRATION }
        )
        expect(promote.status).toBeGreaterThanOrEqual(400)

        const self = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${manager.sellerMemberId}`,
          manager.headers,
          { role_id: fine.data.role.id }
        )
        expect(self.status).toBeGreaterThanOrEqual(400)
      })

      it("moves a deleted role's users to another role", async () => {
        const role = await call("post", "/vendor/roles", owner, {
          name: "Temp",
          permissions: ["product:read"],
        })
        const temp = await staff("temp@roles.test", role.data.role.id)

        const refused = await call("delete", `/vendor/roles/${role.data.role.id}`, owner)
        expect(refused.status).toBeGreaterThanOrEqual(400)

        const deleted = await call(
          "delete",
          `/vendor/roles/${role.data.role.id}?reassign_to=${SellerRole.SUPPORT}`,
          owner
        )
        expect(deleted.status).toBe(200)

        const me = await call("get", "/vendor/members/me", temp.headers)
        expect(me.data.access.role_id).toBe(SellerRole.SUPPORT)

        const builtIn = await call("delete", `/vendor/roles/${SellerRole.SUPPORT}`, owner)
        expect(builtIn.status).toBeGreaterThanOrEqual(400)
      })

      it("never serves another store named in the path", async () => {
        const other = await createSellerUser(container, {
          email: "other-owner@roles.test",
          name: "Other Store",
        })
        const leak = await call("get", `/vendor/sellers/${other.seller.id}`, owner)
        expect(leak.status).toBe(404)
        const members = await call("get", `/vendor/sellers/${other.seller.id}/members`, owner)
        expect(members.status).toBe(404)
      })

      it("limits a member to chosen branches of the store", async () => {
        const location = await call("post", "/vendor/stock-locations", owner, { name: "Branch A" })
        expect(location.status).toBe(201)
        const locationId = location.data.stock_location.id

        const counter = await staff("counter@roles.test", SellerRole.ORDER_MANAGEMENT)

        const empty = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${counter.sellerMemberId}`,
          owner,
          { location_access: "selected", location_ids: [] }
        )
        expect(empty.status).toBeGreaterThanOrEqual(400)

        const foreign = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${counter.sellerMemberId}`,
          owner,
          { location_access: "selected", location_ids: ["sloc_not_ours"] }
        )
        expect(foreign.status).toBeGreaterThanOrEqual(400)

        const ok = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${counter.sellerMemberId}`,
          owner,
          { location_access: "selected", location_ids: [locationId] }
        )
        expect(ok.status).toBe(200)

        const listed = await call("get", `/vendor/sellers/${sellerId}/members`, owner)
        const row = listed.data.seller_members.find((m) => m.id === counter.sellerMemberId)
        expect(row?.location_access).toBe("selected")
        expect(row?.location_ids).toEqual([locationId])

        const me = await call("get", "/vendor/members/me", counter.headers)
        expect(me.data.access.location_access).toBe("selected")
        expect(me.data.access.location_ids).toEqual([locationId])

        const invite = await call("post", `/vendor/sellers/${sellerId}/members`, owner, {
          email: "new@roles.test",
          role_id: SellerRole.SUPPORT,
          location_access: "selected",
          location_ids: [locationId],
        })
        expect(invite.status).toBe(201)
        expect(invite.data.member_invite.location_ids).toEqual([locationId])
      })

      it("shares a pending invite's join link, renewing an expired one", async () => {
        const location = await call("post", "/vendor/stock-locations", owner, { name: "Branch L" })
        const locationId = location.data.stock_location.id
        const invite = await call("post", `/vendor/sellers/${sellerId}/members`, owner, {
          email: "link@roles.test",
          role_id: SellerRole.SUPPORT,
          location_access: "selected",
          location_ids: [locationId],
        })
        const inviteId = invite.data.member_invite.id
        const url = `/vendor/sellers/${sellerId}/members/invites/${inviteId}/link`

        const link = await call("post", url, owner)
        expect(link.status).toBe(200)
        expect(link.data.token).toBe(invite.data.member_invite.token)

        const support = await staff("support-link@roles.test", SellerRole.SUPPORT)
        expect((await call("post", url, support.headers)).status).toBe(403)

        await container
          .resolve<{ updateMemberInvites(d: Record<string, unknown>): Promise<unknown> }>(MercurModules.SELLER)
          .updateMemberInvites({ id: inviteId, expires_at: new Date(Date.now() - 60_000) })
        const renewed = await call("post", url, owner)
        expect(renewed.status).toBe(200)
        expect(renewed.data.renewed).toBe(true)
        expect(renewed.data.token).not.toBe(invite.data.member_invite.token)

        const pending = await container
          .resolve<{ listMemberInvites(f: Record<string, unknown>): Promise<{ location_ids: string[] | null }[]> }>(MercurModules.SELLER)
          .listMemberInvites({ seller_id: sellerId, email: "link@roles.test" })
        expect(pending[0].location_ids).toEqual([locationId])
      })
    })
  },
})
