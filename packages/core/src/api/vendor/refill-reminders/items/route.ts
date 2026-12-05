import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type RefillReminderModuleService from "../../../../modules/refill-reminder/service"
import { VendorListRefillItemsQuery } from "../validators"

// GET /vendor/refill-reminders/items?q=&flagged=&is_active=&limit=&offset=
// The store's chronic medicine list, by name.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const parsed = VendorListRefillItemsQuery.safeParse(req.query)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid filters.")
  }
  const { q, flagged, is_active, limit, offset } = parsed.data

  const filters: Record<string, unknown> = { seller_id: req.seller_context!.seller_id }
  if (q) {
    filters.$or = [{ item_name: { $ilike: `%${q}%` } }, { item_external_id: q }]
  }
  if (flagged) {
    filters.flag = flagged === "true" ? { $ne: null } : null
  }
  if (is_active) {
    filters.is_active = is_active === "true"
  }

  const [refill_items, count] = await req.scope
    .resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
    .listAndCountRefillItems(filters, { order: { item_name: "ASC" }, skip: offset, take: limit })

  res.json({ refill_items, count, offset, limit })
}
