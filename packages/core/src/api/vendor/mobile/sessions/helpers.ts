import { AuthenticatedMedusaRequest, MedusaRequest } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  generateEntityId,
  generateJwtToken,
} from "@medusajs/framework/utils"

import {
  generateRefreshToken,
  hashToken,
  memberSessionConfig,
} from "../../../../modules/member-session/utils/tokens"

export type MobileSessionTokens = {
  session_id: string
  access_token: string
  access_token_expires_at: string
  refresh_token: string
  refresh_token_expires_at: string
}

/** A new session id with its refresh token and the hash that gets stored. */
export const newRefreshToken = (sessionId?: string) => {
  const id = sessionId ?? generateEntityId(undefined, "mdsess")
  const token = generateRefreshToken(id)
  return { id, token, hash: hashToken(token) }
}

/** A short-lived member access token tied to a device session. */
export const signAccessToken = (
  req: MedusaRequest | AuthenticatedMedusaRequest,
  claims: { session_id: string; member_id: string; auth_identity_id: string }
) => {
  const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig
  const ttl = memberSessionConfig().accessTokenTtlSeconds
  const token = generateJwtToken(
    {
      actor_id: claims.member_id,
      actor_type: "member",
      auth_identity_id: claims.auth_identity_id,
      app_metadata: { member_id: claims.member_id },
      user_metadata: {},
      session_id: claims.session_id,
    },
    {
      secret: http.jwtSecret!,
      expiresIn: ttl,
      jwtOptions: http.jwtOptions,
    }
  )
  return { token, expiresAt: new Date(Date.now() + ttl * 1000).toISOString() }
}
