import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { computeRefillReminders } from "../../../../workflows/refill-reminder"

// POST /vendor/refill-reminders/compute: recalculate refill schedules and the
// reminders due now from walk-in sales. Sends nothing; in dry run the new
// reminders are only for review.
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const result = await computeRefillReminders(req.scope, {
    seller_id: req.seller_context!.seller_id,
    trigger: "manual",
  })
  res.json({ result })
}
