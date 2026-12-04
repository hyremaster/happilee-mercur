import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { deleteSlotOverrideWorkflow } from "../../../../../../../workflows/delivery-slot"
import { validateSellerStockLocation } from "../../../../../stock-locations/helpers"

/** DELETE /vendor/delivery-slots/locations/:location_id/overrides/:override_id */
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const locationId = req.params.location_id
  const overrideId = req.params.override_id
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const { result } = await deleteSlotOverrideWorkflow(req.scope).run({
    input: { id: overrideId, stock_location_id: locationId },
  })

  res.status(200).json(result)
}
