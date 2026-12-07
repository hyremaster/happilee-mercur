import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { resolveSellerNavigation } from "../../../../../workflows/storefront-nav"
import { assertOpenSeller } from "../open-seller"

/**
 * GET /store/sellers/:id/navigation
 *
 * Single aggregated storefront navigation payload:
 * - Resolved UI feature flags (`features`)
 * - Top-level categories with visuals, subcategories, and mega-menu sections
 * - Featured active brands
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id: sellerId } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const navigation = await resolveSellerNavigation(req.scope, sellerId)
  res.json(navigation)
}
