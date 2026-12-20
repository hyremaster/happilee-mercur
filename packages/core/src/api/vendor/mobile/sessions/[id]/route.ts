import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import { revokeMemberDeviceSessionsWorkflow } from "../../../../../workflows/member-session"

/** DELETE /vendor/mobile/sessions/:id: sign out one of my own devices. */
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const { result } = await revokeMemberDeviceSessionsWorkflow(req.scope).run({
    input: {
      member_id: req.auth_context.actor_id,
      session_ids: [req.params.id],
      reason: "signed_out_elsewhere",
    },
  })
  if (!result.length) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Device session not found.")
  }
  res.json({ id: req.params.id, object: "mobile_session", deleted: true })
}
