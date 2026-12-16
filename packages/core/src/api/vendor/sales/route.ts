import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { createSale, listSales, sellerCurrency } from "../../../workflows/store-pricing"
import { assertCustomerGroups } from "./helpers"
import type { VendorCreateSaleType } from "./validators"

/** The store's sales, newest first. Price lists managed automatically never show. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const [sales, currency] = await Promise.all([listSales(req.scope, sellerId), sellerCurrency(req.scope, sellerId)])
  res.json({ sales, count: sales.length, currency_code: currency })
}

export const POST = async (req: AuthenticatedMedusaRequest<VendorCreateSaleType>, res: MedusaResponse) => {
  await assertCustomerGroups(req.scope, req.validatedBody.customer_group_ids)
  const sale = await createSale(req.scope, req.seller_context!.seller_id, req.validatedBody)
  res.status(201).json({ sale })
}
