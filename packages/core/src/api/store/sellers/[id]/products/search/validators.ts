import { z } from "zod"
import { SEARCH_PRICE_BUCKETS } from "@mercurjs/types"

/** Values per filter; keeps the Typesense filter expression bounded. */
const MAX_FILTER_VALUES = 50
const list = () => z.array(z.string().trim().min(1).max(200)).max(MAX_FILTER_VALUES).optional()

export const StoreSearchProductsFilters = z
  .object({
    category_ids: list(),
    brands: list(),
    brand_ids: list(),
    forms: list(),
    therapeutic_classes: list(),
    generic_categories: list(),
    tags: list(),
    attributes: list(),
    price_ranges: z
      .array(z.enum(SEARCH_PRICE_BUCKETS.map((b) => b.label) as [string, ...string[]]))
      .max(SEARCH_PRICE_BUCKETS.length)
      .optional(),
    price_min: z.coerce.number().min(0).optional(),
    price_max: z.coerce.number().min(0).optional(),
    discount_min: z.coerce.number().min(0).max(99).optional(),
    rating_min: z.coerce.number().min(0).max(5).optional(),
    in_stock_only: z.boolean().optional(),
    requires_prescription: z.boolean().optional(),
  })
  .optional()

export const StoreSearchProductsBody = z.object({
  query: z.string().max(200).optional().default(""),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  location_id: z.string().trim().min(1).max(100).nullable().optional(),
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
