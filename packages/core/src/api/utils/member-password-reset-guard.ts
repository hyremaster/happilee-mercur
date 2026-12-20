import { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework"
import { getAuthContextFromJwtToken } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import MemberSessionModuleService from "../../modules/member-session/service"
import { revokeMemberDeviceSessionsWorkflow } from "../../workflows/member-session"

type ResetToken = { entity_id?: string; iat?: number }

/**
 * Guards POST /auth/member/emailpass/update (setting a new password with a
 * reset token):
 *
 * - A reset link works once: refused when the password changed after the link
 *   was issued (Medusa's own token stays valid for its whole 15 minutes).
 * - After a successful reset, every mobile session of that person ends at
 *   once, so a stolen phone or token loses access.
 */
export const memberPasswordResetGuard = async (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig
  const token = getAuthContextFromJwtToken(
    req.headers.authorization,
    http.jwtSecret as string,
    ["bearer"],
    ["member"],
    http.jwtPublicKey,
    http.jwtVerifyOptions ?? http.jwtOptions
  ) as ResetToken | null

  if (!token?.entity_id || typeof token.iat !== "number") {
    // Not a reset token: Medusa's own check refuses it.
    return next()
  }

  const auth = req.scope.resolve(Modules.AUTH)
  const [identity] = await auth.listProviderIdentities(
    { entity_id: token.entity_id, provider: "emailpass" },
    { select: ["id", "auth_identity_id", "updated_at"] }
  )
  if (!identity) {
    return next()
  }

  const changedAt = new Date((identity as { updated_at?: Date | string }).updated_at ?? 0).getTime()
  if (changedAt >= token.iat * 1000 + 1000) {
    return next(
      new MedusaError(
        MedusaError.Types.UNAUTHORIZED,
        "This reset link was already used. Ask for a new one."
      )
    )
  }

  const authIdentityId = identity.auth_identity_id
  res.on("finish", () => {
    if (res.statusCode !== 200 || !authIdentityId) {
      return
    }
    void (async () => {
      const service = req.scope.resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)
      const active = await service.listMemberDeviceSessions({
        auth_identity_id: authIdentityId,
        revoked_at: null,
      })
      for (const memberId of new Set(active.map((session) => session.member_id))) {
        await revokeMemberDeviceSessionsWorkflow(req.scope).run({
          input: { member_id: memberId, reason: "password_changed" },
        })
      }
    })().catch((error: Error) =>
      req.scope
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`[password-reset] Couldn't sign out mobile sessions: ${error.message}`)
    )
  })
  next()
}
