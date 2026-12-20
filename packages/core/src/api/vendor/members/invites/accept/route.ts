import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import SellerModuleService from "../../../../../modules/seller/service"
import { VendorAcceptMemberInviteType } from "../../validators"
import { acceptMemberInviteWorkflow } from "../../../../../workflows/seller"
import { memberLabel, recordTeamActivity } from "../../../../utils/vendor-access"

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorAcceptMemberInviteType>,
  res: MedusaResponse
) => {
  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const [invite] = await sellerService.listMemberInvites(
    { token: req.validatedBody.invite_token },
    { take: 1 }
  )

  const { result: member } = await acceptMemberInviteWorkflow(req.scope).run({
    input: {
      invite_token: req.validatedBody.invite_token,
      auth_identity_id: req.auth_context.auth_identity_id,
      member_id: req.auth_context.actor_id,
      first_name: req.validatedBody.first_name ?? undefined,
      last_name: req.validatedBody.last_name ?? undefined,
    },
  })

  if (invite && member) {
    const label = memberLabel(member)
    await recordTeamActivity(req, {
      seller_id: invite.seller_id,
      action: "member_joined",
      subject: label,
      actor: { id: member.id, label },
    })
  }

  res.json({ member })
}
