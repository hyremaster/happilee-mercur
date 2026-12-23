import { z } from "zod"

export type VendorOrderSummaryParamsType = z.infer<typeof VendorOrderSummaryParams>
export const VendorOrderSummaryParams = z.object({
  /** Only this branch's orders. */
  stock_location_id: z.string().min(1).optional(),
})
