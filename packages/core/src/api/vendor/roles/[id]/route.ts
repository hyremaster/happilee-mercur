import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import { listSellerRoleViews, roleDisplayName } from "../../../../modules/seller/utils/seller-roles"
import {
  deleteSellerRoleWorkflow,
  updateSellerRoleWorkflow,
} from "../../../../workflows/seller-role"
import { getActorAccess, recordTeamActivity } from "../../../utils/vendor-access"
import { withRoleFlags } from "../helpers"
import { VendorDeleteRoleParamsType, VendorUpdateRoleType } from "../validators"

const findRole = async (req: AuthenticatedMedusaRequest) => {
  const actor = await getActorAccess(req)
  const roles = await listSellerRoleViews(req.scope, actor.seller_id, actor.features)
  const role = roles.find((candidate) => candidate.id === req.params.id)
  if (!role) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Role not found.")
  }
  const [flagged] = await withRoleFlags(req, actor, [role])
  return flagged
}

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.json({ role: await findRole(req) })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateRoleType>,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  await updateSellerRoleWorkflow(req.scope).run({
    input: {
      seller_id: actor.seller_id,
      actor: { is_owner: actor.is_owner, permissions: actor.permissions },
      role_id: req.params.id,
      name: req.validatedBody.name,
      description: req.validatedBody.description,
      permissions: req.validatedBody.permissions,
    },
  })
  const role = await findRole(req)
  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "role_updated",
    subject: role.name,
  })
  res.json({ role })
}

export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const query = (req.validatedQuery ?? {}) as VendorDeleteRoleParamsType
  const name = await roleDisplayName(req.scope, req.params.id)
  await deleteSellerRoleWorkflow(req.scope).run({
    input: {
      seller_id: actor.seller_id,
      actor: { is_owner: actor.is_owner, permissions: actor.permissions },
      role_id: req.params.id,
      reassign_to: query.reassign_to ?? null,
    },
  })
  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "role_deleted",
    subject: name,
    details: {
      moved_to: query.reassign_to ? await roleDisplayName(req.scope, query.reassign_to) : null,
    },
  })
  res.json({ id: req.params.id, object: "role", deleted: true })
}
