import { z } from "zod"

export const VendorCreateBrand = z
  .object({
    name: z.string().min(1).max(160),
    handle: z.string().min(1).max(160).optional(),
    logo_url: z.string().url().nullable().optional(),
    description: z.string().max(2000).nullable().optional(),
    is_featured: z.boolean().optional(),
    rank: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    metadata: z.record(z.unknown()).nullable().optional(),
  })
  .strict()
export type VendorCreateBrandType = z.infer<typeof VendorCreateBrand>

export const VendorUpdateBrand = z
  .object({
    name: z.string().min(1).max(160).optional(),
    handle: z.string().min(1).max(160).optional(),
    logo_url: z.string().url().nullable().optional(),
    description: z.string().max(2000).nullable().optional(),
    is_featured: z.boolean().optional(),
    rank: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    metadata: z.record(z.unknown()).nullable().optional(),
  })
  .strict()
export type VendorUpdateBrandType = z.infer<typeof VendorUpdateBrand>

export const VendorAssignBrandProducts = z
  .object({
    add: z.array(z.string().min(1)).optional(),
    remove: z.array(z.string().min(1)).optional(),
  })
  .strict()
export type VendorAssignBrandProductsType = z.infer<
  typeof VendorAssignBrandProducts
>
