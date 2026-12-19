import { AuthenticatedMedusaRequest } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import {
  getMemberAccess,
  MemberAccess,
} from "../../../modules/seller/utils/seller-roles"

const CACHE = Symbol("vendorActorAccess")

type RequestWithCache = AuthenticatedMedusaRequest & { [CACHE]?: Promise<MemberAccess | null> }

/** The signed-in member's access in the selected store (cached per request). */
export async function getActorAccess(req: AuthenticatedMedusaRequest): Promise<MemberAccess> {
  const cached = req as RequestWithCache
  const sellerId = req.seller_context?.seller_id
  const memberId = req.auth_context?.actor_id
  if (!sellerId || !memberId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Select a store first.")
  }
  cached[CACHE] ??= getMemberAccess(req.scope, sellerId, memberId)
  const access = await cached[CACHE]
  if (!access) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You are not a member of this store.")
  }
  return access
}
