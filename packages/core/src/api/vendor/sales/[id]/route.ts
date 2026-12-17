import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { deleteSale, getSale, saleLines, sellerCurrency, updateSale } from "../../../../workflows/store-pricing"
import { assertCustomerGroups } from "../helpers"
import type { VendorUpdateSaleType } from "../validators"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const sale = await getSale(req.scope, sellerId, req.params.id)
  const lines = await saleLines(req.scope, sellerId, req.params.id)
  res.json({ sale, lines, currency_code: await sellerCurrency(req.scope, sellerId) })
}

export const POST = async (req: AuthenticatedMedusaRequest<VendorUpdateSaleType>, res: MedusaResponse) => {
  await assertCustomerGroups(req.scope, req.validatedBody.customer_group_ids)
  const sale = await updateSale(req.scope, req.seller_context!.seller_id, req.params.id, req.validatedBody)
  res.json({ sale })
}

export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await deleteSale(req.scope, req.seller_context!.seller_id, req.params.id)
  res.json({ id: req.params.id, object: "sale", deleted: true })
}
