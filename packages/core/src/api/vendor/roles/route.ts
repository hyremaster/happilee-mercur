import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"

import {
  listSellerRoleViews,
  toSellerRoleView,
} from "../../../modules/seller/utils/seller-roles"
import { createSellerRoleWorkflow } from "../../../workflows/seller-role"
import { getActorAccess, recordTeamActivity } from "../../utils/vendor-access"
import { withRoleFlags } from "./helpers"
import { VendorCreateRoleType } from "./validators"

/** GET /vendor/roles: built-in roles and the store's own, with what the signed-in user may do with each. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const roles = await listSellerRoleViews(req.scope, actor.seller_id, actor.features)
  res.json({ roles: await withRoleFlags(req, actor, roles) })
}

/** POST /vendor/roles: create a store role. */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateRoleType>,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  const { result } = await createSellerRoleWorkflow(req.scope).run({
    input: {
      seller_id: actor.seller_id,
      actor: { is_owner: actor.is_owner, permissions: actor.permissions },
      name: req.validatedBody.name,
      description: req.validatedBody.description ?? null,
      permissions: req.validatedBody.permissions,
    },
  })
  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "role_created",
    subject: req.validatedBody.name,
  })
  const view = await toSellerRoleView(req.scope, result, actor.features)
  const [role] = await withRoleFlags(req, actor, [view])
  res.status(201).json({ role })
}
