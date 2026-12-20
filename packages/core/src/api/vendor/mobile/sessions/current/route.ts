import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import { revokeMemberDeviceSessionsWorkflow } from "../../../../../workflows/member-session"
import { tokenSessionId } from "../../../../utils/member-session-guard"

/** DELETE /vendor/mobile/sessions/current: sign this device out. */
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sessionId = tokenSessionId(req)
  if (!sessionId) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This token isn't a device session.")
  }
  await revokeMemberDeviceSessionsWorkflow(req.scope).run({
    input: { member_id: req.auth_context.actor_id, session_ids: [sessionId], reason: "signed_out" },
  })
  res.json({ id: sessionId, object: "mobile_session", deleted: true })
}
