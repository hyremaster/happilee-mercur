import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import MemberSessionModuleService from "../../../../modules/member-session/service"
import { memberSessionConfig } from "../../../../modules/member-session/utils/tokens"
import { createMemberDeviceSessionWorkflow } from "../../../../workflows/member-session"
import { tokenSessionId } from "../../../utils/member-session-guard"
import { MobileSessionTokens, newRefreshToken, signAccessToken } from "./helpers"
import { VendorCreateMobileSessionType } from "./validators"

/**
 * POST /vendor/mobile/sessions
 *
 * Start a device session for the vendor app. Send the token from a sign-in
 * (e.g. POST /auth/member/emailpass) as `Authorization: Bearer`, issued within
 * the last few minutes. Returns a short access token and a refresh token.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateMobileSessionType>,
  res: MedusaResponse<MobileSessionTokens>
) => {
  const context = req.auth_context as typeof req.auth_context & { iat?: number }
  if (tokenSessionId(req)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Use the refresh token to renew a device session."
    )
  }
  const issuedAt = typeof context.iat === "number" ? context.iat * 1000 : 0
  if (Date.now() - issuedAt > memberSessionConfig().loginMaxAgeSeconds * 1000) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Sign in again to add this device.")
  }

  const refresh = newRefreshToken()
  const { result: session } = await createMemberDeviceSessionWorkflow(req.scope).run({
    input: {
      id: refresh.id,
      member_id: context.actor_id,
      auth_identity_id: context.auth_identity_id,
      refresh_token_hash: refresh.hash,
      device_name: req.validatedBody.device_name ?? null,
      platform: req.validatedBody.platform ?? null,
      app_version: req.validatedBody.app_version ?? null,
    },
  })

  const access = signAccessToken(req, {
    session_id: session.id,
    member_id: context.actor_id,
    auth_identity_id: context.auth_identity_id,
  })

  res.status(201).json({
    session_id: session.id,
    access_token: access.token,
    access_token_expires_at: access.expiresAt,
    refresh_token: refresh.token,
    refresh_token_expires_at: new Date(session.expires_at).toISOString(),
  })
}

/** GET /vendor/mobile/sessions: the signed-in person's active devices. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const service = req.scope.resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)
  const now = new Date()
  const rows = await service.listMemberDeviceSessions(
    { member_id: req.auth_context.actor_id, revoked_at: null },
    { order: { last_used_at: "DESC" } }
  )
  const current = tokenSessionId(req)
  res.json({
    sessions: rows
      .filter((row) => new Date(row.expires_at) > now && new Date(row.absolute_expires_at) > now)
      .map((row) => ({
        id: row.id,
        device_name: row.device_name,
        platform: row.platform,
        app_version: row.app_version,
        created_at: row.created_at,
        last_used_at: row.last_used_at,
        expires_at: row.expires_at,
        current: row.id === current,
      })),
  })
}
