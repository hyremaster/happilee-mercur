import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IAuthModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"
import jwt from "jsonwebtoken"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Tokens = {
  session_id: string
  access_token: string
  access_token_expires_at: string
  refresh_token: string
  refresh_token_expires_at: string
}
type ResponseData = Tokens & {
  token: string
  sessions: { id: string; current: boolean; device_name: string | null }[]
  seller_member: { id: string }
}
type Response = { status: number; data: ResponseData }

const PASSWORD = "somepassword"

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - mobile device sessions", () => {
      let container: MedusaContainer
      let sellerId: string
      let email: string
      let counter = 0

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

      const signIn = async () => {
        const res = await call("post", "/auth/member/emailpass", {}, { email, password: PASSWORD })
        expect(res.status).toBe(200)
        return res.data.token
      }

      const startSession = async () => {
        const res = await call(
          "post",
          "/vendor/mobile/sessions",
          { authorization: `Bearer ${await signIn()}` },
          { device_name: "Counter phone", platform: "android", app_version: "1.0.0" }
        )
        expect(res.status).toBe(201)
        return res.data
      }

      const revokedReason = async (sessionId: string) => {
        const [row] = await container
          .resolve<{
            listMemberDeviceSessions(f: Record<string, unknown>): Promise<{ revoked_reason: string | null }[]>
          }>(MercurModules.MEMBER_SESSION)
          .listMemberDeviceSessions({ id: sessionId })
        return row?.revoked_reason ?? null
      }

      const asApp = (accessToken: string) => ({
        authorization: `Bearer ${accessToken}`,
        "x-seller-id": sellerId,
      })

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        counter += 1
        email = `mobile${counter}@sessions.test`
        const created = await createSellerUser(container, { email, name: `Mobile Store ${counter}` })
        sellerId = created.seller.id
      })

      it("signs in, uses the access token, refreshes and rotates", async () => {
        const first = await startSession()
        expect(first.refresh_token.startsWith(`${first.session_id}.`)).toBe(true)

        const me = await call("get", "/vendor/members/me", asApp(first.access_token))
        expect(me.status).toBe(200)

        const list = await call("get", "/vendor/mobile/sessions", asApp(first.access_token))
        expect(list.data.sessions).toEqual([
          expect.objectContaining({ id: first.session_id, current: true, device_name: "Counter phone" }),
        ])

        const second = await call("post", "/vendor/mobile/sessions/refresh", {}, {
          refresh_token: first.refresh_token,
        })
        expect(second.status).toBe(200)
        expect(second.data.refresh_token).not.toBe(first.refresh_token)
        expect((await call("get", "/vendor/members/me", asApp(second.data.access_token))).status).toBe(200)

        // The old refresh token coming back means a copy exists: the session ends.
        const reused = await call("post", "/vendor/mobile/sessions/refresh", {}, {
          refresh_token: first.refresh_token,
        })
        expect(reused.status).toBe(401)
        expect(await revokedReason(first.session_id)).toBe("refresh_token_reused")
        const after = await call("post", "/vendor/mobile/sessions/refresh", {}, {
          refresh_token: second.data.refresh_token,
        })
        expect(after.status).toBe(401)
        expect((await call("get", "/vendor/members/me", asApp(second.data.access_token))).status).toBe(401)
      })

      it("only starts a session from a fresh sign-in token", async () => {
        const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
        const { data: members } = await container
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({ entity: "member", fields: ["id"], filters: { email } })
        const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
        const [identity] = await auth.listAuthIdentities({
          provider_identities: { entity_id: email },
        })
        const old = jwt.sign(
          {
            actor_id: members[0].id,
            actor_type: "member",
            auth_identity_id: identity.id,
            app_metadata: { member_id: members[0].id },
            iat: Math.floor(Date.now() / 1000) - 3600,
          },
          config.projectConfig.http.jwtSecret as string,
          { expiresIn: "1d" }
        )
        const res = await call("post", "/vendor/mobile/sessions", { authorization: `Bearer ${old}` })
        expect(res.status).toBe(401)
      })

      it("signs a device out, right away", async () => {
        const session = await startSession()
        const out = await call("delete", "/vendor/mobile/sessions/current", asApp(session.access_token))
        expect(out.status).toBe(200)
        expect((await call("get", "/vendor/members/me", asApp(session.access_token))).status).toBe(401)
        const refresh = await call("post", "/vendor/mobile/sessions/refresh", {}, {
          refresh_token: session.refresh_token,
        })
        expect(refresh.status).toBe(401)
      })

      it("ends sessions after a password change or removal from every store", async () => {
        const kept = await startSession()
        await new Promise((resolve) => setTimeout(resolve, 1500))
        await container
          .resolve<IAuthModuleService>(Modules.AUTH)
          .updateProvider("emailpass", { entity_id: email, password: "a-new-password" })
        const afterPassword = await call("post", "/vendor/mobile/sessions/refresh", {}, {
          refresh_token: kept.refresh_token,
        })
        expect(afterPassword.status).toBe(401)
        expect(await revokedReason(kept.session_id)).toBe("password_changed")

        const res = await call("post", "/auth/member/emailpass", {}, { email, password: "a-new-password" })
        const fresh = await call("post", "/vendor/mobile/sessions", { authorization: `Bearer ${res.data.token}` })
        expect(fresh.status).toBe(201)
        const sellerService = container.resolve<{
          listSellerMembers(f: Record<string, unknown>): Promise<{ id: string }[]>
          deleteSellerMembers(ids: string[]): Promise<void>
        }>(MercurModules.SELLER)
        const memberships = await sellerService.listSellerMembers({ seller_id: sellerId })
        await sellerService.deleteSellerMembers(memberships.map((m) => m.id))
        const afterRemoval = await call("post", "/vendor/mobile/sessions/refresh", {}, {
          refresh_token: fresh.data.refresh_token,
        })
        expect(afterRemoval.status).toBe(401)
        expect(await revokedReason(fresh.data.session_id)).toBe("member_removed")
      })

      it("slows down refresh guessing", async () => {
        let last = 0
        for (let i = 0; i < 32; i++) {
          const res = await call("post", "/vendor/mobile/sessions/refresh", {}, {
            refresh_token: `mdsess_FAKE${i}.not-a-real-secret`,
          })
          last = res.status
        }
        expect(last).toBe(429)
      })
    })
  },
})
