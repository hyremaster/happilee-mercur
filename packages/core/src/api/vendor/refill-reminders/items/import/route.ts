import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { importRefillItems } from "../../../../../workflows/refill-reminder"
import { VendorImportRefillItemsType } from "../../validators"

// POST /vendor/refill-reminders/items/import { provider_id, mode, rows }
// Load the pharmacist-marked chronic list. The panel reads the sheet and sends
// the item codes; unknown codes are reported, not created.
export const POST = async (req: AuthenticatedMedusaRequest<VendorImportRefillItemsType>, res: MedusaResponse) => {
  res.json(await importRefillItems(req.scope, { seller_id: req.seller_context!.seller_id, ...req.validatedBody }))
}
