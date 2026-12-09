import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { deleteSlotTemplateWorkflow } from "../../../../../../../workflows/delivery-slot"
import { validateSellerStockLocation } from "../../../../../stock-locations/helpers"

/** DELETE /vendor/delivery-slots/locations/:location_id/templates/:template_id */
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const locationId = req.params.location_id
  const templateId = req.params.template_id
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const { result } = await deleteSlotTemplateWorkflow(req.scope).run({
    input: { id: templateId, stock_location_id: locationId },
  })

  res.status(200).json(result)
}
