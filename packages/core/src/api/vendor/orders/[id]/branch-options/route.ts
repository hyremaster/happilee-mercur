import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { computeOrderBranchOptions } from "../../../../../workflows/marketplace-profile/utils/order-branch-options"
import { validateSellerOrder } from "../../helpers"

/**
 * GET /vendor/orders/:id/branch-options
 *
 * Each branch of the store, with how many of the order's remaining items it
 * has free, whether it delivers to the order's address, and whether its
 * booked slot has room: what "Change branch" shows.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  await validateSellerOrder(req.scope, sellerId, req.params.id)
  res.json(await computeOrderBranchOptions(req.scope, sellerId, req.params.id))
}
