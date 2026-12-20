process.env.MOBILE_MIN_VERSION_ANDROID = "1.2.0"
process.env.MOBILE_LATEST_VERSION_ANDROID = "1.4.0"
process.env.MOBILE_FEATURES = "products,!stock_edit"
process.env.MOBILE_SUPPORT_EMAIL = "support@example.com"

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

jest.setTimeout(60000)

type Response = { status: number; data: Record<string, unknown>; headers: Record<string, string> }

medusaIntegrationTestRunner({
  testSuite: ({ api }) => {
    const get = (url: string): Promise<Response> =>
      api.get(url).catch((error: { response: Response }) => error.response)

    describe("Vendor - mobile app config (no sign-in)", () => {
      it("lists sign-in methods", async () => {
        const res = await get("/vendor/auth/methods")
        expect(res.status).toBe(200)
        expect(res.data).toEqual({
          methods: [
            expect.objectContaining({
              id: "emailpass",
              type: "password",
              sign_in: { method: "POST", path: "/auth/member/emailpass", fields: ["email", "password"] },
            }),
          ],
          password_reset: expect.objectContaining({
            available: false,
            request: expect.objectContaining({ path: "/auth/member/emailpass/reset-password" }),
            update: expect.objectContaining({ path: "/auth/member/emailpass/update" }),
          }),
          session: { create_path: "/vendor/mobile/sessions", refresh_path: "/vendor/mobile/sessions/refresh" },
        })
        expect(res.headers["cache-control"]).toBe("public, max-age=300")
      })

      it("returns app settings and the update answer", async () => {
        const res = await get("/vendor/mobile/config")
        expect(res.status).toBe(200)
        expect(res.data).toEqual(
          expect.objectContaining({
            api_version: 1,
            support: { email: "support@example.com", phone: null },
            features: { products: true, stock_edit: false },
            update: null,
          })
        )
        expect((res.data.versions as Record<string, { minimum: string | null }>).android.minimum).toBe("1.2.0")

        expect((await get("/vendor/mobile/config?platform=android&app_version=1.1.0")).data.update).toBe("required")
        expect((await get("/vendor/mobile/config?platform=android&app_version=1.3.0")).data.update).toBe("recommended")
        expect((await get("/vendor/mobile/config?platform=android&app_version=1.4.0")).data.update).toBe("none")
        expect((await get("/vendor/mobile/config?platform=ios&app_version=0.1")).data.update).toBe("none")
      })

      it("refuses bad platform or version", async () => {
        expect((await get("/vendor/mobile/config?platform=web&app_version=1.0.0")).status).toBe(400)
        expect((await get("/vendor/mobile/config?platform=android&app_version=latest")).status).toBe(400)
      })
    })
  },
})
