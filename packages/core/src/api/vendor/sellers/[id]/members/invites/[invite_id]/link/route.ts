import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import SellerModuleService from "../../../../../../../../modules/seller/service"
import {
  enabledPermissionKeys,
  isPermissionSubset,
  rolePermissionKeys,
} from "../../../../../../../../modules/seller/utils/seller-roles"
import { resendMemberInviteWorkflow } from "../../../../../../../../workflows/seller"
import { getActorAccess } from "../../../../../../../utils/vendor-access"

/**
 * POST /vendor/sellers/:id/members/invites/:invite_id/link
 *
 * The join link token of a pending invite, so it can be shared by hand while
 * email isn't set up. An expired invite is renewed first (new token, new
 * expiry). Only for people who may give that invite's role and branches.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const [invite] = await sellerService.listMemberInvites({
    id: req.params.invite_id,
    seller_id: actor.seller_id,
  })

  if (!invite) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invite not found.")
  }
  if (invite.accepted) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This invite has already been accepted.")
  }

  if (!actor.is_owner) {
    const enabled = new Set(enabledPermissionKeys(actor.features))
    const roleKeys = (await rolePermissionKeys(req.scope, invite.role_id)).filter((key) =>
      enabled.has(key)
    )
    const actorAllBranches = actor.location_access === "all"
    const inviteBranches = invite.location_access === "selected" ? invite.location_ids ?? [] : null
    const branchesOk = actorAllBranches
      ? true
      : !!inviteBranches && inviteBranches.every((id) => actor.location_ids.includes(id))
    if (!isPermissionSubset(roleKeys, actor.permissions) || !branchesOk) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This invite gives access you don't have, so you can't share its link."
      )
    }
  }

  if (new Date(invite.expires_at) > new Date()) {
    return res.json({ token: invite.token, expires_at: invite.expires_at })
  }

  const { result } = await resendMemberInviteWorkflow(req.scope).run({
    input: { invite_id: invite.id, seller_id: actor.seller_id },
  })
  const renewed = result[0]
  res.json({ token: renewed.token, expires_at: renewed.expires_at, renewed: true })
}
