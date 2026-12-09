import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { assignProductsToBrandWorkflow } from "../../../../../workflows/brand"
import type { VendorAssignBrandProductsType } from "../../validators"

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorAssignBrandProductsType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const brandId = req.params.id

  const { result } = await assignProductsToBrandWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      brand_id: brandId,
      add: req.validatedBody.add,
      remove: req.validatedBody.remove,
    },
  })

  res.json(result)
}
