import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { VendorProductOverviewDetailResponse } from "@mercurjs/types"

import { buildProductOverview } from "../../../../workflows/product-overview"
import { validateSellerProduct } from "../../products/helpers"

// GET /vendor/product-overview/:id: one product's readiness, price, stock per branch and sales.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<VendorProductOverviewDetailResponse>) => {
  const sellerId = req.seller_context!.seller_id
  await validateSellerProduct(req.scope, sellerId, req.params.id)
  const [product] = await buildProductOverview(req.scope, sellerId, { product_ids: [req.params.id] })
  if (!product) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Product with id: ${req.params.id} was not found`)
  res.json({ product })
}
