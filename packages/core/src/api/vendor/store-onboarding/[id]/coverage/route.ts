import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import {
  buildSellerCoverage,
  listBranchRoutingStates,
} from "../../../../../workflows/marketplace-profile/utils/branch-coverage"
import { assertStoreOwnership } from "../../helpers"

/**
 * GET /vendor/store-onboarding/:id/coverage
 *
 * Where the store delivers, for the Branches & delivery settings: each
 * branch's pin and whether it takes orders, and the pincodes around the
 * branches with the branches whose delivery areas cover each one and how many
 * shoppers asked for it in the last 30 days.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)

  const branches = await listBranchRoutingStates(req.scope, sellerId)
  const pincodes = await buildSellerCoverage(req.scope, sellerId, branches)

  res.json({ branches, pincodes })
}
