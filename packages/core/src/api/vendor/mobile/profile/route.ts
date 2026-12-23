import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import type { VendorMobileProfileResponse } from "@mercurjs/types"

import { roleDisplayName } from "../../../../modules/seller/utils/seller-roles"
import { getActorAccess } from "../../../utils/vendor-access"
import { allowedLocationIds } from "../../../utils/vendor-access/branch-scope"
import { listVisibleBranches } from "../../products/helpers"

type ProfileRow = {
  member: { id: string; email: string; first_name: string | null; last_name: string | null }
  seller: {
    id: string
    name: string
    email: string
    phone: string | null
    logo: string | null
    professional_details?: { corporate_name: string | null } | null
  }
}

/** GET /vendor/mobile/profile: who is signed in and the selected store, for the app's profile screen. */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<VendorMobileProfileResponse>
) => {
  const sellerId = req.seller_context!.seller_id
  const access = await getActorAccess(req)
  const allowed = allowedLocationIds(req)
  const [{ data }, role, branches] = await Promise.all([
    req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "seller_member",
      fields: [
        "member.id",
        "member.email",
        "member.first_name",
        "member.last_name",
        "seller.id",
        "seller.name",
        "seller.email",
        "seller.phone",
        "seller.logo",
        "seller.professional_details.corporate_name",
      ],
      filters: { seller_id: sellerId, member_id: req.auth_context.actor_id },
    }),
    roleDisplayName(req.scope, access.role_id),
    listVisibleBranches(req.scope, sellerId, allowed),
  ])
  const row = data[0] as unknown as ProfileRow | undefined
  if (!row) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Profile not found.")
  }

  const { member, seller } = row
  res.json({
    profile: {
      id: member.id,
      name: [member.first_name, member.last_name].filter(Boolean).join(" ") || null,
      email: member.email,
      role,
      is_owner: access.is_owner,
      store: {
        id: seller.id,
        name: seller.name,
        organisation_name: seller.professional_details?.corporate_name || null,
        email: seller.email,
        phone: seller.phone,
        logo: seller.logo,
      },
      all_branches: !allowed,
      branches,
    },
  })
}
