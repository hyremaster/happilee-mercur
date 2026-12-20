process.env.MOBILE_TEST_PASSWORD = "seed-test-password-123"
process.env.MOBILE_TEST_EMAIL_PREFIX = "seedcheck"

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import seedMobileTestAccounts from "../../../../apps/api/src/scripts/seed-mobile-test-accounts"

jest.setTimeout(180000)

type Response = { status: number; data: Record<string, any> }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Seed script: mobile test accounts", () => {
      let container: MedusaContainer

      const call = (method: "get" | "post", url: string, headers: Record<string, string>, body?: Record<string, unknown>) =>
        (method === "post" ? api.post(url, body ?? {}, { headers }) : api.get(url, { headers })).catch(
          (error: { response: Response }) => error.response
        ) as Promise<Response>

      /** Sign in like the app: password → device session → store. */
      const signIn = async (email: string, sellerId: string) => {
        const login = await call("post", "/auth/member/emailpass", {}, { email, password: "seed-test-password-123" })
        expect(login.status).toBe(200)
        const session = await call("post", "/vendor/mobile/sessions", { authorization: `Bearer ${login.data.token}` }, {
          device_name: "Test phone",
          platform: "android",
        })
        expect(session.status).toBe(201)
        return { authorization: `Bearer ${session.data.access_token}`, "x-seller-id": sellerId }
      }

      beforeAll(() => {
        container = getContainer()
      })

      it("creates a store the app can use with each role", async () => {
        const rbac = container.resolve<{ syncRegisteredPolicies(): Promise<void> }>(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch(() => undefined)

        const seeded = (await seedMobileTestAccounts({ container, args: [] } as never)) as {
          seller_id: string
          branch_ids: string[]
          emails: Record<string, string>
        }
        expect(seeded.emails.owner).toBe("seedcheck-owner@example.com")

        const owner = await signIn(seeded.emails.owner, seeded.seller_id)
        const stores = await call("get", "/vendor/sellers", { authorization: owner.authorization })
        expect(stores.data.seller_members.length).toBe(1)
        expect((await call("get", "/vendor/orders?view=compact", owner)).data.orders).toHaveLength(2)
        const scan = await call("get", "/vendor/mobile/product-lookup?code=MT-PARA-10", owner)
        expect(scan.data.matches).toHaveLength(1)

        const staff = await signIn(seeded.emails.staff, seeded.seller_id)
        expect((await call("get", "/vendor/orders?view=compact", staff)).data.orders).toHaveLength(2)

        const branch = await signIn(seeded.emails.branch, seeded.seller_id)
        const me = await call("get", "/vendor/members/me", branch)
        expect(me.data.access).toEqual(
          expect.objectContaining({ location_access: "selected", location_ids: [seeded.branch_ids[0]] })
        )
        expect((await call("get", "/vendor/orders?view=compact", branch)).data.orders).toHaveLength(1)

        // Running it again changes nothing.
        const again = (await seedMobileTestAccounts({ container, args: [] } as never)) as { already: boolean }
        expect(again.already).toBe(true)
      })
    })
  },
})
