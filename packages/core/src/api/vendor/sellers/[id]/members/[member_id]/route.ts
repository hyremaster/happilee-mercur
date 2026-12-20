import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import { VendorUpdateMemberRoleType } from "../../../validators"
import {
  removeSellerMemberAccessWorkflow,
  updateSellerMemberAccessWorkflow,
} from "../../../../../../workflows/seller-role"
import SellerModuleService from "../../../../../../modules/seller/service"
import { roleDisplayName } from "../../../../../../modules/seller/utils/seller-roles"
import {
  getActorAccess,
  memberLabel,
  recordTeamActivity,
} from "../../../../../utils/vendor-access"

/** The store member being changed, with their person, for the activity log. */
async function loadTarget(req: AuthenticatedMedusaRequest, sellerId: string) {
  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const [target] = await sellerService.listSellerMembers(
    { id: req.params.member_id, seller_id: sellerId },
    { relations: ["member"], take: 1 }
  )
  return target ?? null
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateMemberRoleType>,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  const before = await loadTarget(req, actor.seller_id)

  await updateSellerMemberAccessWorkflow(req.scope).run({
    input: {
      seller_id: actor.seller_id,
      actor,
      seller_member_id: req.params.member_id,
      role_id: req.validatedBody.role_id,
      location_access: req.validatedBody.location_access,
      location_ids: req.validatedBody.location_ids,
    },
  })

  if (before) {
    const roleChanged =
      !!req.validatedBody.role_id && req.validatedBody.role_id !== before.role_id
    await recordTeamActivity(req, {
      seller_id: actor.seller_id,
      action: "access_changed",
      subject: before.member ? memberLabel(before.member) : null,
      details: {
        from_role: roleChanged ? await roleDisplayName(req.scope, before.role_id) : null,
        to_role: roleChanged ? await roleDisplayName(req.scope, req.validatedBody.role_id) : null,
        branches_changed:
          req.validatedBody.location_access !== undefined ||
          req.validatedBody.location_ids !== undefined,
      },
    })
  }

  res.status(200).json({})
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  const before = await loadTarget(req, actor.seller_id)

  await removeSellerMemberAccessWorkflow(req.scope).run({
    input: {
      seller_id: actor.seller_id,
      actor,
      seller_member_id: req.params.member_id,
    },
  })

  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "member_removed",
    subject: before?.member ? memberLabel(before.member) : null,
  })

  res.status(200).json({
    id: req.params.member_id,
    object: "seller_member",
    deleted: true,
  })
}
