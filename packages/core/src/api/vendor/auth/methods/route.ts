import { MedusaRequest, MedusaResponse } from "@medusajs/framework"

import { enabledSignInMethods, passwordResetFlow } from "../../mobile/_lib/app-config"

/**
 * GET /vendor/auth/methods (public)
 *
 * How store staff can sign in. Each method's `sign_in` call returns a sign-in
 * token; the mobile app trades it for a device session at
 * POST /vendor/mobile/sessions.
 */
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "public, max-age=300")
  res.json({
    methods: enabledSignInMethods(),
    password_reset: passwordResetFlow(),
    session: { create_path: "/vendor/mobile/sessions", refresh_path: "/vendor/mobile/sessions/refresh" },
  })
}
