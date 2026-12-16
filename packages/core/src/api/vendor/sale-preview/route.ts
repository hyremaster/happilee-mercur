import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { assertSellerSale, previewSale, sellerCurrency } from "../../../workflows/store-pricing"
import type { VendorPreviewSaleType } from "../sales/validators"

/** What a sale would do to each chosen product's price, without saving anything. */
export const POST = async (req: AuthenticatedMedusaRequest<VendorPreviewSaleType>, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const body = req.validatedBody
  if (body.exclude_price_list_id) await assertSellerSale(req.scope, sellerId, body.exclude_price_list_id)
  const lines = await previewSale(req.scope, sellerId, body)
  res.json({
    lines,
    lowered_count: lines.filter((l) => l.lowers_price).length,
    saved_count: lines.filter((l) => l.will_save).length,
    currency_code: await sellerCurrency(req.scope, sellerId),
  })
}
