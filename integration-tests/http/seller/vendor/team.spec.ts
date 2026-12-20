import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { IRbacModuleService } from "@medusajs/types"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { SellerRole } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Invite = { id: string; email: string; token: string; expires_at: string }
type Activity = { action: string; subject_label: string | null; actor_label: string | null }
type ResponseData = {
  member_invite: Invite
  member_invites: Invite[]
  activities: Activity[]
  seller_members: { id: string; is_owner: boolean; role_id: string; last_seen_at: string | null }[]
}
type Response = { status: number; data: ResponseData }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - team: invites, activity, last seen, ownership", () => {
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

      const activity = async (headers: Headers = owner) =>
        (await call("get", `/vendor/sellers/${sellerId}/team/activity`, headers)).data.activities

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
          email: "owner@team.test",
          name: "Team Store",
        })
        sellerId = created.seller.id
        owner = created.headers
      })

      afterAll(() => {
        process.env.VENDOR_PERMISSIONS_MODE = previousMode
      })

      it("invites several people at once and logs each invite", async () => {
        const res = await call("post", `/vendor/sellers/${sellerId}/members`, owner, {
          emails: ["a@team.test", "b@team.test", "A@team.test"],
          role_id: SellerRole.ORDER_MANAGEMENT,
        })
        expect(res.status).toBe(201)
        expect(res.data.member_invites.map((i) => i.email)).toEqual(["a@team.test", "b@team.test"])
        expect(res.data.member_invite.email).toBe("a@team.test")

        const single = await call("post", `/vendor/sellers/${sellerId}/members`, owner, {
          email: "c@team.test",
          role_id: SellerRole.ORDER_MANAGEMENT,
        })
        expect(single.status).toBe(201)
        expect(single.data.member_invite.email).toBe("c@team.test")

        const none = await call("post", `/vendor/sellers/${sellerId}/members`, owner, {
          role_id: SellerRole.ORDER_MANAGEMENT,
        })
        expect(none.status).toBe(400)

        const sent = (await activity())
          .filter((r) => r.action === "invite_sent")
          .map((r) => r.subject_label)
          .sort()
        expect(sent).toEqual(["a@team.test", "b@team.test", "c@team.test"])
      })

      it("resends and cancels invites, only for people who may manage them", async () => {
        const res = await call("post", `/vendor/sellers/${sellerId}/members`, owner, {
          email: "d@team.test",
          role_id: SellerRole.ORDER_MANAGEMENT,
        })
        const invite = res.data.member_invite

        const resent = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/invites/${invite.id}/resend`,
          owner
        )
        expect(resent.status).toBe(200)
        expect(resent.data.member_invite.email).toBe("d@team.test")
        expect(resent.data.member_invite.token).not.toBe(invite.token)

        const support = await staff("support@team.test", SellerRole.SUPPORT)
        const refused = await call(
          "delete",
          `/vendor/sellers/${sellerId}/members/invites/${resent.data.member_invite.id}`,
          support.headers
        )
        expect(refused.status).toBe(403)

        const cancelled = await call(
          "delete",
          `/vendor/sellers/${sellerId}/members/invites/${resent.data.member_invite.id}`,
          owner
        )
        expect(cancelled.status).toBe(200)

        const left = await call("get", `/vendor/sellers/${sellerId}/members/invites`, owner)
        expect((left.data as unknown as { member_invites: Invite[] }).member_invites).toHaveLength(0)

        const actions = (await activity()).map((r) => r.action)
        expect(actions).toEqual(expect.arrayContaining(["invite_resent", "invite_cancelled"]))
      })

      it("records when members last used the store", async () => {
        await call("get", "/vendor/orders", owner)
        // The write runs in the background; give it a moment.
        await new Promise((resolve) => setTimeout(resolve, 500))
        const members = await call("get", `/vendor/sellers/${sellerId}/members`, owner)
        const me = members.data.seller_members.find((m) => m.is_owner)
        expect(me?.last_seen_at).toBeTruthy()
      })

      it("logs access changes and removals", async () => {
        const packer = await staff("packer@team.test", SellerRole.SUPPORT)
        const changed = await call(
          "post",
          `/vendor/sellers/${sellerId}/members/${packer.sellerMemberId}`,
          owner,
          { role_id: SellerRole.ORDER_MANAGEMENT }
        )
        expect(changed.status).toBe(200)
        const removed = await call(
          "delete",
          `/vendor/sellers/${sellerId}/members/${packer.sellerMemberId}`,
          owner
        )
        expect(removed.status).toBe(200)

        const rows = await activity()
        expect(rows.map((r) => r.action)).toEqual(
          expect.arrayContaining(["access_changed", "member_removed"])
        )
        expect(rows.find((r) => r.action === "member_removed")?.actor_label).toBeTruthy()
      })

      it("lets only the owner transfer ownership, confirmed by the store name", async () => {
        const admin = await staff("admin@team.test", SellerRole.SELLER_ADMINISTRATION)
        const url = `/vendor/sellers/${sellerId}/team/ownership`

        const notOwner = await call("post", url, admin.headers, {
          seller_member_id: admin.sellerMemberId,
          confirm_name: "Team Store",
        })
        expect(notOwner.status).toBeGreaterThanOrEqual(400)

        const wrongName = await call("post", url, owner, {
          seller_member_id: admin.sellerMemberId,
          confirm_name: "Another store",
        })
        expect(wrongName.status).toBe(400)

        const done = await call("post", url, owner, {
          seller_member_id: admin.sellerMemberId,
          confirm_name: "team store",
        })
        expect(done.status).toBe(200)

        const members = await call("get", `/vendor/sellers/${sellerId}/members`, admin.headers)
        const newOwner = members.data.seller_members.find((m) => m.id === admin.sellerMemberId)
        const oldOwner = members.data.seller_members.find((m) => m.id !== admin.sellerMemberId)
        expect(newOwner?.is_owner).toBe(true)
        expect(oldOwner?.is_owner).toBe(false)
        expect(oldOwner?.role_id).toBe(SellerRole.SELLER_ADMINISTRATION)

        expect((await activity(admin.headers)).map((r) => r.action)).toContain(
          "ownership_transferred"
        )
      })
    })
  },
})
