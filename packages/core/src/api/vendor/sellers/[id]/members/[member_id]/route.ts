import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"

import { VendorUpdateMemberRoleType } from "../../../validators"
import {
  removeSellerMemberAccessWorkflow,
  updateSellerMemberAccessWorkflow,
} from "../../../../../../workflows/seller-role"
import { getActorAccess } from "../../../../../utils/vendor-access"

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateMemberRoleType>,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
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

  res.status(200).json({})
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  await removeSellerMemberAccessWorkflow(req.scope).run({
    input: {
      seller_id: actor.seller_id,
      actor,
      seller_member_id: req.params.member_id,
    },
  })

  res.status(200).json({
    id: req.params.member_id,
    object: "seller_member",
    deleted: true,
  })
}
