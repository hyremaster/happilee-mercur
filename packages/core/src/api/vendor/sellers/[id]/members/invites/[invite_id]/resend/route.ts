import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"

import { resendMemberInviteWorkflow } from "../../../../../../../../workflows/seller"
import {
  getActorAccess,
  recordTeamActivity,
} from "../../../../../../../utils/vendor-access"
import { loadManageableInvite } from "../../helpers"

/**
 * POST /vendor/sellers/:id/members/invites/:invite_id/resend
 *
 * Send a pending or expired invite again: a new join link valid for another
 * 7 days (the old link stops working), and a new invite email when email is
 * set up.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const invite = await loadManageableInvite(req, actor, req.params.invite_id)

  const { result } = await resendMemberInviteWorkflow(req.scope).run({
    input: { invite_id: invite.id, seller_id: actor.seller_id },
  })
  const renewed = result[0]

  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "invite_resent",
    subject: invite.email,
  })

  res.json({
    member_invite: {
      id: renewed.id,
      email: renewed.email,
      token: renewed.token,
      expires_at: renewed.expires_at,
    },
  })
}
