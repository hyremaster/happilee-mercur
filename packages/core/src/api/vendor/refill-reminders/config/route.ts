import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { retrieveRefillConfig, saveRefillConfig } from "../../../../workflows/refill-reminder"
import { VendorUpdateRefillReminderConfigType } from "../validators"

// GET /vendor/refill-reminders/config: the store's refill reminder settings
// (defaults until it saves its own).
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.json({ config: await retrieveRefillConfig(req.scope, req.seller_context!.seller_id) })
}

// POST /vendor/refill-reminders/config: change the settings sent.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateRefillReminderConfigType>,
  res: MedusaResponse
) => {
  res.json({ config: await saveRefillConfig(req.scope, req.seller_context!.seller_id, req.validatedBody) })
}
