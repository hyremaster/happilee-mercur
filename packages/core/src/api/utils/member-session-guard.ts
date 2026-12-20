import {
  AuthenticatedMedusaRequest,
  MedusaNextFunction,
  MedusaResponse,
} from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import MemberSessionModuleService from "../../modules/member-session/service"

/** The device session an access token belongs to, if it came from one. */
export const tokenSessionId = (req: AuthenticatedMedusaRequest): string | null => {
  const value = (req.auth_context as { session_id?: unknown } | undefined)?.session_id
  return typeof value === "string" ? value : null
}

/**
 * Access tokens issued to a device session stop working as soon as the
 * session is revoked or ends, not only when they expire.
 */
export async function memberSessionGuard(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  const sessionId = tokenSessionId(req)
  if (!sessionId) {
    return next()
  }
  try {
    const service = req.scope.resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)
    const [session] = await service.listMemberDeviceSessions({ id: sessionId })
    const now = new Date()
    if (
      !session ||
      session.revoked_at ||
      new Date(session.expires_at) <= now ||
      new Date(session.absolute_expires_at) <= now
    ) {
      return next(new MedusaError(MedusaError.Types.UNAUTHORIZED, "Signed out. Sign in again."))
    }
    return next()
  } catch (error) {
    return next(error)
  }
}
