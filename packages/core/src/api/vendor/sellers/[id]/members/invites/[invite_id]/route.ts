import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"

import { deleteMemberInviteWorkflow } from "../../../../../../../workflows/seller"
import {
  getActorAccess,
  recordTeamActivity,
} from "../../../../../../utils/vendor-access"
import { loadManageableInvite } from "../helpers"

/**
 * DELETE /vendor/sellers/:id/members/invites/:invite_id
 *
 * Cancel a pending invite: its join link stops working at once.
 */
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const invite = await loadManageableInvite(req, actor, req.params.invite_id)

  await deleteMemberInviteWorkflow(req.scope).run({
    input: { invite_id: invite.id },
  })

  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "invite_cancelled",
    subject: invite.email,
  })

  res.json({ id: invite.id, object: "member_invite", deleted: true })
}
