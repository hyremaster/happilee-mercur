import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { endSale } from "../../../../../workflows/store-pricing"

/** Ends a sale now; prices go back to what they were. */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sale = await endSale(req.scope, req.seller_context!.seller_id, req.params.id)
  res.json({ sale })
}
