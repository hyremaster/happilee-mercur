import { z } from "@medusajs/framework/zod"

export const VendorProductOverviewParams = z.object({
  /** Only the rows (quick), or only the counts and filter lists (whole catalogue). Both when left out. */
  part: z.enum(["rows", "counts"]).optional(),
  view: z.enum(["all", "live", "not_live", "ready", "attention", "out_of_stock", "discounted", "no_photo", "no_category", "no_description"]).optional(),
  q: z.string().optional(),
  brand_id: z.string().optional(),
  category_id: z.string().optional(),
  source: z.enum(["synced", "manual"]).optional(),
  sort: z.enum(["best", "low_stock", "ready", "name", "updated"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
})
export type VendorProductOverviewParamsType = z.infer<typeof VendorProductOverviewParams>

export const VendorProductBatch = z
  .object({
    action: z.enum(["publish", "unpublish", "set_category", "set_brand"]),
    product_ids: z.array(z.string().min(1)).min(1).max(500),
    category_id: z.string().min(1).optional(),
    brand_id: z.string().min(1).optional(),
  })
  .strict()
  .refine((b) => b.action !== "set_category" || !!b.category_id, { message: "category_id is required", path: ["category_id"] })
  .refine((b) => b.action !== "set_brand" || !!b.brand_id, { message: "brand_id is required", path: ["brand_id"] })
export type VendorProductBatchType = z.infer<typeof VendorProductBatch>

const UI_COMPONENTS = ["select", "multivalue", "unit", "toggle", "text_area", "color_picker"] as const

export const VendorCreateAttribute = z
  .object({
    name: z.string().trim().min(1).max(80),
    ui_component: z.enum(UI_COMPONENTS),
    values: z.array(z.string().trim().min(1).max(80)).max(100).optional().default([]),
    product_category_ids: z.array(z.string().min(1)).min(1),
    is_required: z.boolean().optional().default(false),
    is_filterable: z.boolean().optional().default(false),
    unit: z.string().trim().max(12).optional(),
  })
  .strict()
export type VendorCreateAttributeType = z.infer<typeof VendorCreateAttribute>

export const VendorUpdateAttribute = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    values: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
    product_category_ids: z.array(z.string().min(1)).min(1).optional(),
    is_required: z.boolean().optional(),
    is_filterable: z.boolean().optional(),
    unit: z.string().trim().max(12).optional(),
  })
  .strict()
export type VendorUpdateAttributeType = z.infer<typeof VendorUpdateAttribute>
