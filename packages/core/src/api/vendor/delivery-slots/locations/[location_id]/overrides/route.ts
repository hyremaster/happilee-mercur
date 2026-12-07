import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { upsertSlotOverrideWorkflow } from "../../../../../../workflows/delivery-slot"
import { validateSellerStockLocation } from "../../../../stock-locations/helpers"
import { VendorUpsertSlotOverrideType } from "../../../validators"

/** POST /vendor/delivery-slots/locations/:location_id/overrides */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertSlotOverrideType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const locationId = req.params.location_id
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const { result: override } = await upsertSlotOverrideWorkflow(req.scope).run({
    input: {
      stock_location_id: locationId,
      ...req.validatedBody,
    },
  })

  res.status(200).json({ override })
}
