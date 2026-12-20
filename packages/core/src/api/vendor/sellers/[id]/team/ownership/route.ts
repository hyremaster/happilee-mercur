import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, SellerRole } from "@mercurjs/types"

import SellerModuleService from "../../../../../../modules/seller/service"
import { VendorTransferOwnershipType } from "../../../validators"
import {
  getActorAccess,
  memberLabel,
  recordTeamActivity,
} from "../../../../../utils/vendor-access"

/**
 * POST /vendor/sellers/:id/team/ownership
 *
 * The owner hands the store to another member. The new owner gets every
 * permission and all branches; the old owner stays on as an Administrator.
 * Confirmed by typing the store's name.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorTransferOwnershipType>,
  res: MedusaResponse
) => {
  const actor = await getActorAccess(req)
  if (!actor.is_owner) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Only the store owner can transfer ownership."
    )
  }

  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const seller = await sellerService.retrieveSeller(actor.seller_id)
  const typed = req.validatedBody.confirm_name.trim().toLowerCase()
  if (typed !== (seller.name ?? "").trim().toLowerCase()) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Type the store's name exactly to confirm."
    )
  }

  const [target] = await sellerService.listSellerMembers(
    { id: req.validatedBody.seller_member_id, seller_id: actor.seller_id },
    { relations: ["member"], take: 1 }
  )
  if (!target) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "That person isn't in this store.")
  }
  if (target.id === actor.seller_member_id || target.is_owner) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "They already own this store.")
  }
  if (target.member && target.member.is_active === false) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This person's account is switched off, so they can't own the store."
    )
  }

  await sellerService.updateSellerMembers([
    {
      id: target.id,
      is_owner: true,
      role_id: SellerRole.SELLER_ADMINISTRATION,
      location_access: "all",
      location_ids: null,
    },
    {
      id: actor.seller_member_id,
      is_owner: false,
      role_id: SellerRole.SELLER_ADMINISTRATION,
      location_access: "all",
      location_ids: null,
    },
  ])

  await recordTeamActivity(req, {
    seller_id: actor.seller_id,
    action: "ownership_transferred",
    subject: target.member ? memberLabel(target.member) : null,
  })

  res.json({ seller_member_id: target.id, is_owner: true })
}
