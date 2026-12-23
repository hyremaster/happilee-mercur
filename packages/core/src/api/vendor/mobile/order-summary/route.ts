import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import type { VendorOrderSummaryResponse } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  localDateInTimezone,
  localDateTimeToUtc,
} from "../../../../modules/delivery-slot/utils/capacity"
import { allowedLocationIds, listReadableOrderIds } from "../../../utils/vendor-access/branch-scope"
import { summarizeOrders } from "../../orders/order-pool"
import { assertBranchVisible } from "../../products/helpers"
import type { VendorOrderSummaryParamsType } from "./validators"

/** GET /vendor/mobile/order-summary: how many orders came in today, and in all, by status group. */
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorOrderSummaryParamsType>,
  res: MedusaResponse<VendorOrderSummaryResponse>
) => {
  const { stock_location_id } = req.validatedQuery as VendorOrderSummaryParamsType
  const sellerId = req.seller_context!.seller_id
  const allowed = allowedLocationIds(req)
  if (stock_location_id) {
    await assertBranchVisible(req.scope, sellerId, allowed, stock_location_id)
  }

  const timezone = DEFAULT_SLOT_TIMEZONE
  const today = localDateTimeToUtc(localDateInTimezone(new Date(), timezone), "00:00", timezone)
  const counts = await summarizeOrders(
    req.scope,
    {
      sellerId,
      readableIds: allowed ? Array.from(await listReadableOrderIds(req.scope, sellerId, allowed)) : null,
      locationIds: stock_location_id ? [stock_location_id] : [],
    },
    today
  )
  res.json({ order_summary: { ...counts, today_starts_at: today.toISOString(), timezone } })
}
