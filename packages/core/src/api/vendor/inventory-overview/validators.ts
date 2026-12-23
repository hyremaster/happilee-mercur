import { z } from "@medusajs/framework/zod"

export const VendorInventoryOverviewParams = z.object({
  /** `low`: a few left at a branch. `out`: none left at a branch. */
  view: z.enum(["all", "low", "out"]).optional().default("all"),
  /** Name or SKU. */
  q: z.string().optional(),
  /** Only items kept at this branch, counted there. */
  location_id: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
})
export type VendorInventoryOverviewParamsType = z.infer<typeof VendorInventoryOverviewParams>
