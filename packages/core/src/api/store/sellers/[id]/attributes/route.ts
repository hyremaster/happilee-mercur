import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import {
  expandSellerCategoryIds,
  listAttributesForSeller,
} from "../../../../../workflows/storefront-nav"
import { assertOpenSeller } from "../open-seller"

/**
 * GET /store/sellers/:id/attributes
 *
 * Lists filterable attributes (with ordered possible_values carrying normalized
 * handles & icons) accessible to an OPEN seller.
 * Query params: `handle` (e.g. `concern`), `category_id`.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id: sellerId } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const { handle, category_id } = req.query as Record<string, unknown>

  let categoryIds: string[] | undefined
  if (typeof category_id === "string" && category_id.trim()) {
    categoryIds = await expandSellerCategoryIds(req.scope, sellerId, [
      category_id.trim(),
    ])
  }

  const attributes = await listAttributesForSeller(req.scope, sellerId, {
    onlyFilterable: true,
    handle: typeof handle === "string" && handle.trim() ? handle : undefined,
    categoryIds,
  })

  res.json({
    attributes,
    count: attributes.length,
  })
}
