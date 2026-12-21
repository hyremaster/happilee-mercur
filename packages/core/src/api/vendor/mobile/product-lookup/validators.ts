import { z } from "zod"

export type VendorProductLookupParamsType = z.infer<typeof VendorProductLookupParams>
export const VendorProductLookupParams = z.object({
  code: z.string().trim().min(1).max(100),
  /** Also say whether each match is on sale at this branch. */
  stock_location_id: z.string().min(1).optional(),
})
