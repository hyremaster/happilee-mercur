import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import SellerModuleService from "../../../../../../modules/seller/service"
import { VendorTeamActivityParams } from "../../../validators"
import { getActorAccess } from "../../../../../utils/vendor-access"

/**
 * GET /vendor/sellers/:id/team/activity
 *
 * The store's team activity, newest first: invites, access changes, removals,
 * role changes and ownership transfers.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  const params = VendorTeamActivityParams.parse(req.query ?? {})
  const limit = params.limit ?? 50
  const offset = params.offset ?? 0

  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const [rows, count] = await sellerService.listAndCountMemberActivities(
    { seller_id: actor.seller_id },
    { order: { created_at: "DESC" }, take: limit, skip: offset }
  )

  res.json({
    activities: rows.map((row) => ({
      id: row.id,
      action: row.action,
      actor_member_id: row.actor_member_id,
      actor_label: row.actor_label,
      subject_label: row.subject_label,
      details: row.details,
      created_at: row.created_at,
    })),
    count,
    limit,
    offset,
  })
}
