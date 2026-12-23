import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { VendorInventoryOverviewDetailResponse } from "@mercurjs/types"

import { loadInventoryDetail } from "../../../../workflows/inventory-overview"
import { allowedLocationIds } from "../../../utils/vendor-access/branch-scope"
import { validateSellerInventoryItem } from "../../inventory-items/helpers"
import { listVisibleBranches } from "../../products/helpers"

// GET /vendor/inventory-overview/:id: one item's stock and on-sale switch at
// each branch, and the orders holding stock.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<VendorInventoryOverviewDetailResponse>
) => {
  const sellerId = req.seller_context!.seller_id
  await validateSellerInventoryItem(req.scope, sellerId, req.params.id)
  const branches = await listVisibleBranches(req.scope, sellerId, allowedLocationIds(req))
  const item = await loadInventoryDetail(req.scope, sellerId, req.params.id, branches)
  if (!item) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Inventory item with id: ${req.params.id} was not found`)
  }
  res.json({ item })
}
