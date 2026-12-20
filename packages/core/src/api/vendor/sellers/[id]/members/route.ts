import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MemberInviteDTO } from "@mercurjs/types"

import { VendorInviteMemberType } from "../../validators"
import { inviteSellerMemberWorkflow } from "../../../../../workflows/seller-role"
import { roleDisplayName } from "../../../../../modules/seller/utils/seller-roles"
import { getActorAccess, recordTeamActivity } from "../../../../utils/vendor-access"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data: sellerMembers, metadata } = await query.graph({
    entity: "seller_member",
    fields: req.queryConfig.fields,
    filters: {
      seller_id: req.params.id,
    },
    pagination: req.queryConfig.pagination,
  })

  res.json({
    seller_members: sellerMembers,
    count: metadata!.count,
    offset: metadata!.skip,
    limit: metadata!.take,
  })
}

/**
 * POST /vendor/sellers/:id/members: invite one person (`email`) or several
 * (`emails`) with the same role and branches. Answers `member_invite` (the
 * first) and `member_invites` (all).
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorInviteMemberType>,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  const body = req.validatedBody
  const seen = new Set<string>()
  const emails = [body.email, ...(body.emails ?? [])]
    .filter((email): email is string => !!email)
    .map((email) => email.trim())
    .filter((email) => {
      const key = email.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  const roleName = await roleDisplayName(req.scope, body.role_id)

  const invites: MemberInviteDTO[] = []
  for (const email of emails) {
    const { result: invite } = await inviteSellerMemberWorkflow(req.scope).run({
      input: {
        seller_id: actor.seller_id,
        actor,
        email,
        role_id: body.role_id,
        location_access: body.location_access,
        location_ids: body.location_ids,
      },
    })
    invites.push(invite)
    await recordTeamActivity(req, {
      seller_id: actor.seller_id,
      action: "invite_sent",
      subject: email,
      details: { role: roleName },
    })
  }

  res.status(201).json({ member_invite: invites[0], member_invites: invites })
}
