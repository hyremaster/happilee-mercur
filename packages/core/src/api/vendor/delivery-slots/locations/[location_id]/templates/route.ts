import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { upsertSlotTemplateWorkflow } from "../../../../../../workflows/delivery-slot"
import { validateSellerStockLocation } from "../../../../stock-locations/helpers"
import { VendorUpsertSlotTemplateType } from "../../../validators"

/** POST /vendor/delivery-slots/locations/:location_id/templates */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertSlotTemplateType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const locationId = req.params.location_id
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const { result: template } = await upsertSlotTemplateWorkflow(req.scope).run({
    input: {
      stock_location_id: locationId,
      ...req.validatedBody,
    },
  })

  res.status(200).json({ template })
}
