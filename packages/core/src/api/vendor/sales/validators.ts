import { z } from "zod"

const isoDate = z
  .string()
  .refine((s) => !Number.isNaN(new Date(s).getTime()), "Enter a valid date and time.")

export const SaleRuleSchema = z
  .object({
    discount_type: z.enum(["percent", "amount_off", "fixed_price"]),
    discount_value: z.number().min(0).max(10_000_000),
    round_down: z.boolean().optional().default(true),
    include_unchanged: z.boolean().optional().default(false),
  })
  .strict()
  .refine((r) => r.discount_type !== "percent" || (r.discount_value > 0 && r.discount_value <= 100), {
    message: "Percent off must be more than 0 and at most 100.",
    path: ["discount_value"],
  })
  .refine((r) => r.discount_type !== "amount_off" || r.discount_value > 0, {
    message: "Amount off must be more than 0.",
    path: ["discount_value"],
  })

const productIds = z.array(z.string().min(1)).min(1).max(1000)
const groupIds = z.array(z.string().min(1)).max(20)

const datesInOrder = (d: { starts_at?: string | null; ends_at?: string | null }) =>
  !d.starts_at || !d.ends_at || new Date(d.ends_at).getTime() > new Date(d.starts_at).getTime()

export const VendorCreateSale = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).nullable().optional(),
    status: z.enum(["active", "draft"]).optional().default("active"),
    starts_at: isoDate.nullable().optional(),
    ends_at: isoDate.nullable().optional(),
    customer_group_ids: groupIds.optional().default([]),
    rule: SaleRuleSchema,
    product_ids: productIds,
  })
  .strict()
  .refine(datesInOrder, { message: "The end must be after the start.", path: ["ends_at"] })
export type VendorCreateSaleType = z.infer<typeof VendorCreateSale>

export const VendorUpdateSale = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    status: z.enum(["active", "draft"]).optional(),
    starts_at: isoDate.nullable().optional(),
    ends_at: isoDate.nullable().optional(),
    customer_group_ids: groupIds.optional(),
    rule: SaleRuleSchema.optional(),
    product_ids: productIds.optional(),
  })
  .strict()
  .refine((d) => (d.rule === undefined) === (d.product_ids === undefined), {
    message: "Send the discount rule and the products together.",
    path: ["rule"],
  })
  .refine(datesInOrder, { message: "The end must be after the start.", path: ["ends_at"] })
export type VendorUpdateSaleType = z.infer<typeof VendorUpdateSale>

export const VendorPreviewSale = z
  .object({
    rule: SaleRuleSchema,
    product_ids: productIds,
    exclude_price_list_id: z.string().min(1).nullable().optional(),
  })
  .strict()
export type VendorPreviewSaleType = z.infer<typeof VendorPreviewSale>

export const VendorDuplicateSale = z.object({ title: z.string().trim().min(1).max(120).optional() }).strict()
export type VendorDuplicateSaleType = z.infer<typeof VendorDuplicateSale>

export const VendorSetProductPricing = z
  .object({
    variants: z
      .array(
        z
          .object({
            variant_id: z.string().min(1),
            mrp: z.number().min(0).max(10_000_000).nullable().optional(),
            offer_price: z.number().min(0).max(10_000_000).nullable(),
          })
          .strict()
      )
      .min(1)
      .max(200),
  })
  .strict()
export type VendorSetProductPricingType = z.infer<typeof VendorSetProductPricing>
