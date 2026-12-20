process.env.MEMBER_RESET_PASSWORD_URL = "https://vendor.example.com/reset-password"
process.env.MEMBER_RESET_PASSWORD_URL_MOBILE = "https://app.example.com/reset"

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { INotificationModuleService, MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(120000)

type Response = { status: number; data: Record<string, string> }
type Sent = { to: string; template: string; data: { reset_url: string } }

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - member password reset", () => {
      let container: MedusaContainer
      let sent: Sent[]
      let run = 0

      const post = (url: string, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
        api
          .post(url, body, { headers })
          .catch((error: { response: Response }) => error.response) as Promise<Response>

      const requestReset = (email: string, metadata: Record<string, unknown> = {}) =>
        post("/auth/member/emailpass/reset-password", { identifier: email, metadata })

      /** The reset email for `email`, once the subscriber has sent it. */
      const emailFor = async (email: string) => {
        for (let i = 0; i < 50; i++) {
          const found = sent.filter((n) => n.to === email)
          if (found.length) {
            return found[found.length - 1]
          }
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        return null
      }

      const tokenOf = (mail: Sent | null) => new URL(mail!.data.reset_url).searchParams.get("token")!

      beforeAll(() => {
        container = getContainer()
      })

      beforeEach(async () => {
        run += 1
        sent = []
        const notifications = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
        jest.spyOn(notifications, "createNotifications").mockImplementation((async (input: Sent) => {
          sent.push(input)
          return { id: `noti_${sent.length}` }
        }) as unknown as INotificationModuleService["createNotifications"])
      })

      afterEach(() => {
        jest.restoreAllMocks()
      })

      it("emails a one-use link that sets the password and signs phones out", async () => {
        const email = `reset${run}@reset.test`
        await createSellerUser(container, { email, name: `Reset ${run}` })

        // A phone signed in before the reset.
        const signIn = await post("/auth/member/emailpass", { email, password: "somepassword" })
        const session = await post("/vendor/mobile/sessions", {}, { authorization: `Bearer ${signIn.data.token}` })
        expect(session.status).toBe(201)

        expect((await requestReset(email)).status).toBe(201)
        const mail = await emailFor(email)
        expect(mail?.template).toBe("memberPasswordReset")
        expect(mail?.data.reset_url).toMatch(/^https:\/\/vendor\.example\.com\/reset-password\?token=/)

        const token = tokenOf(mail)
        const update = await post(
          "/auth/member/emailpass/update",
          { password: "a-new-password" },
          { authorization: `Bearer ${token}` }
        )
        expect(update.status).toBe(200)

        expect((await post("/auth/member/emailpass", { email, password: "somepassword" })).status).toBe(401)
        expect((await post("/auth/member/emailpass", { email, password: "a-new-password" })).status).toBe(200)

        // The phone's session ends straight away.
        let revoked: string | null = null
        for (let i = 0; i < 30 && !revoked; i++) {
          const [row] = await container
            .resolve<{ listMemberDeviceSessions(f: Record<string, unknown>): Promise<{ revoked_reason: string | null }[]> }>(
              MercurModules.MEMBER_SESSION
            )
            .listMemberDeviceSessions({ id: session.data.session_id })
          revoked = row.revoked_reason
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        expect(revoked).toBe("password_changed")

        // The same link can't be used again.
        await new Promise((resolve) => setTimeout(resolve, 1100))
        const again = await post(
          "/auth/member/emailpass/update",
          { password: "third-password" },
          { authorization: `Bearer ${token}` }
        )
        expect(again.status).toBe(401)
        expect(again.data.message).toMatch(/already used/)
      })

      it("uses the app link when asked from the app, and says nothing about unknown addresses", async () => {
        const email = `app${run}@reset.test`
        await createSellerUser(container, { email, name: `App ${run}` })
        expect((await requestReset(email, { client: "mobile" })).status).toBe(201)
        expect((await emailFor(email))?.data.reset_url).toMatch(/^https:\/\/app\.example\.com\/reset\?token=/)

        expect((await requestReset(`nobody${run}@reset.test`)).status).toBe(201)
        await new Promise((resolve) => setTimeout(resolve, 500))
        expect(sent.filter((n) => n.to === `nobody${run}@reset.test`)).toHaveLength(0)
      })

      it("limits reset requests per address", async () => {
        const email = `limit${run}@reset.test`
        const statuses: number[] = []
        for (let i = 0; i < 4; i++) {
          statuses.push((await requestReset(email)).status)
        }
        expect(statuses).toEqual([201, 201, 201, 429])
      })
    })
  },
})
