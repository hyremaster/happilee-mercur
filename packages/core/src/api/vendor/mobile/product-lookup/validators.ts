import { z } from "zod"

export type VendorProductLookupParamsType = z.infer<typeof VendorProductLookupParams>
export const VendorProductLookupParams = z.object({
  code: z.string().trim().min(1).max(100),
})
