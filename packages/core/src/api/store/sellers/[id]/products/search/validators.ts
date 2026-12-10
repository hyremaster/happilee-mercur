import { z } from "zod"

export const StoreSearchProductsFilters = z
  .object({
    category_ids: z.array(z.string().min(1)).optional(),
    brands: z.array(z.string().min(1)).optional(),
    brand_ids: z.array(z.string().min(1)).optional(),
    forms: z.array(z.string().min(1)).optional(),
    therapeutic_classes: z.array(z.string().min(1)).optional(),
    generic_categories: z.array(z.string().min(1)).optional(),
    tags: z.array(z.string().min(1)).optional(),
    attributes: z.array(z.string().min(1)).optional(),
    price_min: z.coerce.number().min(0).optional(),
    price_max: z.coerce.number().min(0).optional(),
    discount_min: z.coerce.number().min(0).max(99).optional(),
    in_stock_only: z.boolean().optional(),
    requires_prescription: z.boolean().optional(),
  })
  .optional()

export const StoreSearchProductsBody = z.object({
  query: z.string().max(200).optional().default(""),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  location_id: z.string().min(1).nullable().optional(),
  sort: z
    .enum([
      "relevance",
      "price_asc",
      "price_desc",
      "discount_desc",
      "newest",
      "popularity",
      "rating",
    ])
    .optional()
    .default("relevance"),
  facet_query: z.string().max(100).optional(),
  filters: StoreSearchProductsFilters,
})

export type StoreSearchProductsBodyType = z.infer<typeof StoreSearchProductsBody>
