import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { IRbacModuleService } from "@medusajs/types"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import {
  MercurModules,
  SELLER_ROLE_PERMISSIONS,
  SellerRole,
  StoreIndustry,
} from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Headers = { headers: Record<string, string> }
type Response = { status: number; data: Record<string, unknown> }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - role permissions and store features", () => {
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

      /** A second person, added to the owner's store with the given role. */
      const staff = async (email: string, role: SellerRole): Promise<Headers> => {
        const other = await createSellerUser(container, { email, name: `Other ${email}` })
        await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: other.member.id, role_id: role },
        })
        return {
          headers: { ...other.headers.headers, "x-seller-id": sellerId },
        }
      }

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        // The runner empties every table between tests, including the RBAC
        // policies Medusa writes once at startup.
        const rbac = container.resolve<
          IRbacModuleService & { syncRegisteredPolicies(): Promise<void> }
        >(Modules.RBAC)
        // On the first test the startup sync may still be running.
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) {
            throw error
          }
        })
        process.env.VENDOR_PERMISSIONS_MODE = "enforce"
        const created = await createSellerUser(container, {
          email: "owner@perm.test",
          name: "Permission Store",
        })
        sellerId = created.seller.id
        owner = created.headers
      })

      afterAll(() => {
        process.env.VENDOR_PERMISSIONS_MODE = previousMode
      })

      it("lets each built-in role use only its own areas", async () => {
        const support = await staff("support@perm.test", SellerRole.SUPPORT)
        const inventory = await staff("inventory@perm.test", SellerRole.INVENTORY_MANAGEMENT)

        expect((await call("get", "/vendor/orders", support)).status).toBe(200)
        expect((await call("get", "/vendor/members/me", support)).status).toBe(200)
        expect((await call("post", "/vendor/products", support, { title: "Nope" })).status).toBe(403)
        expect((await call("get", `/vendor/sellers/${sellerId}/members`, support)).status).toBe(403)

        expect((await call("get", "/vendor/orders", inventory)).status).toBe(403)
        expect((await call("get", "/vendor/products", inventory)).status).toBe(200)

        expect((await call("get", "/vendor/orders", owner)).status).toBe(200)
        expect((await call("get", `/vendor/sellers/${sellerId}/members`, owner)).status).toBe(200)
      })

      it("checks store settings reached through store-onboarding/:id", async () => {
        const support = await staff("support2@perm.test", SellerRole.SUPPORT)

        const refused = await call(
          "get",
          `/vendor/store-onboarding/${sellerId}/payment-gateways`,
          support
        )
        expect(refused.status).toBe(403)

        const allowed = await call(
          "get",
          `/vendor/store-onboarding/${sellerId}/payment-gateways`,
          owner
        )
        expect(allowed.status).toBe(200)
      })

      it("hides an area the store's type doesn't have, even from the owner", async () => {
        const before = await call("get", "/vendor/refill-reminders/config", owner)
        expect(before.status).toBe(404)

        await container
          .resolve<{
            createStoreProfiles(data: { seller_id: string; industry: StoreIndustry }): Promise<unknown>
          }>(MercurModules.MARKETPLACE_PROFILE)
          .createStoreProfiles({ seller_id: sellerId, industry: StoreIndustry.PHARMACY })

        const after = await call("get", "/vendor/refill-reminders/config", owner)
        expect(after.status).toBe(200)
      })

      it("only logs refusals in log mode", async () => {
        const inventory = await staff("inventory2@perm.test", SellerRole.INVENTORY_MANAGEMENT)
        process.env.VENDOR_PERMISSIONS_MODE = "log"

        expect((await call("get", "/vendor/orders", inventory)).status).toBe(200)
      })

      it("keeps built-in roles equal to their permission list", async () => {
        const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
        await call("get", "/vendor/members/me", owner)

        const policies = await rbac.listPoliciesForRole(SellerRole.SUPPORT)
        const keys = policies.map((policy) => policy.key).sort()
        expect(keys).toEqual([...(SELLER_ROLE_PERMISSIONS[SellerRole.SUPPORT] as string[])].sort())
      })
    })
  },
})
