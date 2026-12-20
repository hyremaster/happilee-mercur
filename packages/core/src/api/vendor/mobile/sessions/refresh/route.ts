import { MedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import {
  hashToken,
  parseRefreshToken,
} from "../../../../../modules/member-session/utils/tokens"
import { refreshMemberDeviceSessionWorkflow } from "../../../../../workflows/member-session"
import { MobileSessionTokens, newRefreshToken, signAccessToken } from "../helpers"
import { VendorRefreshMobileSessionType } from "../validators"

/**
 * POST /vendor/mobile/sessions/refresh
 *
 * Swap a refresh token for a new access token and a new refresh token (the old
 * one stops working). Answers 401 when the device must sign in again: session
 * signed out or expired, password changed, removed from every store, or a
 * refresh token that was already used.
 */
export const POST = async (
  req: MedusaRequest<VendorRefreshMobileSessionType>,
  res: MedusaResponse<MobileSessionTokens>
) => {
  const presented = req.validatedBody.refresh_token
  const parsed = parseRefreshToken(presented)
  if (!parsed) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Sign in again.")
  }

  const next = newRefreshToken(parsed.sessionId)
  const { result } = await refreshMemberDeviceSessionWorkflow(req.scope).run({
    input: {
      session_id: parsed.sessionId,
      presented_hash: hashToken(presented),
      next_hash: next.hash,
    },
  })

  if (result.status !== "ok") {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Sign in again.")
  }

  const access = signAccessToken(req, {
    session_id: result.session_id,
    member_id: result.member_id,
    auth_identity_id: result.auth_identity_id,
  })

  res.json({
    session_id: result.session_id,
    access_token: access.token,
    access_token_expires_at: access.expiresAt,
    refresh_token: next.token,
    refresh_token_expires_at: new Date(result.expires_at).toISOString(),
  })
}
