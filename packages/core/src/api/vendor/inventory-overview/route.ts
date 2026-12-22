import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { VendorInventoryOverviewResponse } from "@mercurjs/types"

import { loadCountSource, pageInventoryOverview } from "../../../workflows/inventory-overview"
import { allowedLocationIds } from "../../utils/vendor-access/branch-scope"
import { assertBranchVisible, listVisibleBranches } from "../products/helpers"
import type { VendorInventoryOverviewParamsType } from "./validators"

// GET /vendor/inventory-overview: the store's stock per item and branch, with
// how many items are low or out at a branch. Always read live, never cached.
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorInventoryOverviewParamsType>,
  res: MedusaResponse<VendorInventoryOverviewResponse>
) => {
  const { view, q, location_id, limit, offset } = req.validatedQuery as VendorInventoryOverviewParamsType
  const sellerId = req.seller_context!.seller_id
  const allowed = allowedLocationIds(req)
  if (location_id) {
    await assertBranchVisible(req.scope, sellerId, allowed, location_id)
  }

  const [branches, source] = await Promise.all([
    listVisibleBranches(req.scope, sellerId, allowed),
    loadCountSource(req.scope, sellerId),
  ])
  const scope = {
    branches: location_id ? branches.filter((b) => b.id === location_id) : branches,
    keptOnly: !!location_id || !!allowed,
  }
  const page = await pageInventoryOverview(req.scope, sellerId, scope, { view, q, limit, offset })
  res.json({ ...page, offset, limit, branches, source })
}
