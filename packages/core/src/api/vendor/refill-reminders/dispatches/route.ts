import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, RefillDispatchStatus } from "@mercurjs/types"

import type RefillReminderModuleService from "../../../../modules/refill-reminder/service"
import {
  locationNamesOf,
  OPEN_DISPATCH_STATUSES,
  retrieveRefillConfig,
  toReviewDispatch,
} from "../../../../workflows/refill-reminder"
import { VendorListRefillDispatchesQuery } from "../validators"

// GET /vendor/refill-reminders/dispatches?status=open&location=&q=&limit=&offset=
// Refill reminders for review: soonest due first. Phones are masked; `q`
// matches a medicine or the greeting name.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const parsed = VendorListRefillDispatchesQuery.safeParse(req.query)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid filters.")
  }
  const { status, location, q, limit, offset } = parsed.data
  const sellerId = req.seller_context!.seller_id

  const filters: Record<string, unknown> = { seller_id: sellerId }
  if (status === "open") {
    filters.status = OPEN_DISPATCH_STATUSES
  } else if (status === "sent") {
    // Sent history: everything that went out, whatever happened next.
    filters.status = [
      RefillDispatchStatus.SENT,
      RefillDispatchStatus.DELIVERED,
      RefillDispatchStatus.READ,
      RefillDispatchStatus.FAILED,
    ]
  } else if (status !== "all") {
    filters.status = status
  }
  if (location) {
    filters.location_external_id = location
  }

  const rows = await req.scope
    .resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
    .listRefillDispatches(filters, {
      order: status === "sent" ? { sent_at: "DESC" } : { due_on: "ASC", created_at: "ASC" },
      take: null,
    })
  const config = await retrieveRefillConfig(req.scope, sellerId)
  const names = await locationNamesOf(req.scope, sellerId, config.provider_id)

  const needle = q?.toLowerCase()
  const matching = rows
    .map((row) => toReviewDispatch(row as unknown as Parameters<typeof toReviewDispatch>[0], names))
    .filter(
      (d) =>
        !needle ||
        d.greeting_name.toLowerCase().includes(needle) ||
        d.items.some((item) => item.item_names.some((name) => name.toLowerCase().includes(needle)))
    )

  res.json({ refill_dispatches: matching.slice(offset, offset + limit), count: matching.length, offset, limit })
}
