import { AuthenticatedMedusaRequest } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MemberInviteDTO, MercurModules } from "@mercurjs/types"

import SellerModuleService from "../../../../../../modules/seller/service"
import {
  enabledPermissionKeys,
  isPermissionSubset,
  MemberAccess,
  rolePermissionKeys,
} from "../../../../../../modules/seller/utils/seller-roles"

/**
 * A pending invite of the selected store that the signed-in member may manage
 * (share, resend, cancel): only for people who may give that invite's role
 * and branches themselves.
 */
export async function loadManageableInvite(
  req: AuthenticatedMedusaRequest,
  actor: MemberAccess,
  inviteId: string
): Promise<MemberInviteDTO> {
  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const [invite] = await sellerService.listMemberInvites({
    id: inviteId,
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
        "This invite gives access you don't have, so you can't manage it."
      )
    }
  }

  return invite as MemberInviteDTO
}
