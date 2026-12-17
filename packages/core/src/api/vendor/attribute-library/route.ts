import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { VendorAttributeLibraryResponse } from "@mercurjs/types"

import { buildAttributeLibrary } from "../../../workflows/product-overview"

// GET /vendor/attribute-library: the marketplace's attributes and the store's own, with usage.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<VendorAttributeLibraryResponse>) => {
  res.json({ attributes: await buildAttributeLibrary(req.scope, req.seller_context!.seller_id) })
}
