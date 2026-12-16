import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { duplicateSale, getSale } from "../../../../../workflows/store-pricing"
import type { VendorDuplicateSaleType } from "../../validators"

/** A copy as an unscheduled draft, with prices worked out from today's MRPs. */
export const POST = async (req: AuthenticatedMedusaRequest<VendorDuplicateSaleType>, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const source = await getSale(req.scope, sellerId, req.params.id)
  const title = req.validatedBody.title ?? `${source.title} (copy)`.slice(0, 120)
  const sale = await duplicateSale(req.scope, sellerId, req.params.id, title)
  res.status(201).json({ sale })
}
