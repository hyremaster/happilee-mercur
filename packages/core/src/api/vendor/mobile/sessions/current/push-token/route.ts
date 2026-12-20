import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import { setMemberPushTokenWorkflow } from "../../../../../../workflows/member-session"
import { tokenSessionId } from "../../../../../utils/member-session-guard"
import { VendorSetPushTokenType } from "../../validators"

const currentSession = (req: AuthenticatedMedusaRequest) => {
  const sessionId = tokenSessionId(req)
  if (!sessionId) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This token isn't a device session.")
  }
  return sessionId
}

/**
 * POST /vendor/mobile/sessions/current/push-token
 * Register this device's Firebase Cloud Messaging token (send it again when
 * Firebase gives the app a new one).
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetPushTokenType>,
  res: MedusaResponse
) => {
  const sessionId = currentSession(req)
  await setMemberPushTokenWorkflow(req.scope).run({
    input: { session_id: sessionId, push_token: req.validatedBody.token },
  })
  res.json({ session_id: sessionId, push: true })
}

/** DELETE /vendor/mobile/sessions/current/push-token: stop pushes to this device. */
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sessionId = currentSession(req)
  await setMemberPushTokenWorkflow(req.scope).run({
    input: { session_id: sessionId, push_token: null },
  })
  res.json({ session_id: sessionId, push: false })
}
