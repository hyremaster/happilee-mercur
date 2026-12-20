import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"

import { resendMemberInviteWorkflow } from "../../../../../../../../workflows/seller"
import { getActorAccess } from "../../../../../../../utils/vendor-access"
import { loadManageableInvite } from "../../helpers"

/**
 * POST /vendor/sellers/:id/members/invites/:invite_id/link
 *
 * The join link token of a pending invite, so it can be shared by hand while
 * email isn't set up. An expired invite is renewed first (new token, new
 * expiry). Only for people who may give that invite's role and branches.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const invite = await loadManageableInvite(req, actor, req.params.invite_id)

  if (new Date(invite.expires_at) > new Date()) {
    return res.json({ token: invite.token, expires_at: invite.expires_at })
  }

  const { result } = await resendMemberInviteWorkflow(req.scope).run({
    input: { invite_id: invite.id, seller_id: actor.seller_id },
  })
  const renewed = result[0]
  res.json({ token: renewed.token, expires_at: renewed.expires_at, renewed: true })
}
