import { z } from "zod"

const KEY_PATTERN = /^[a-zA-Z0-9_-]+$/

const uniqueTrimmed = (max: number, maxLen: number) =>
  z
    .array(z.string().trim().min(1).max(maxLen))
    .max(max)
    .transform((values) => [...new Set(values)])

export const VendorUpsertSearchSynonym = z
  .object({
    synonym_key: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(KEY_PATTERN, "synonym_key may only contain letters, numbers, hyphens, and underscores"),
    root: z.string().trim().min(1).max(100).nullable().optional(),
    terms: uniqueTrimmed(30, 100).pipe(z.array(z.string()).min(1)),
    is_active: z.boolean().optional().default(true),
  })
  .strict()
  .refine(
    (data) => Boolean(data.root) || data.terms.length >= 2,
    "Multi-way synonyms require at least 2 different terms (or specify a root for a one-way synonym)."
  )

export type VendorUpsertSearchSynonymType = z.infer<typeof VendorUpsertSearchSynonym>

/**
 * Pin/hide rules only. Raw Typesense `filter_by` is not accepted: it ran
 * unchecked against the shared collection.
 */
export const VendorUpsertSearchOverride = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(KEY_PATTERN, "name may only contain letters, numbers, hyphens, and underscores"),
    query: z.string().trim().min(1).max(120),
    match_type: z.enum(["exact", "contains"]).optional().default("exact"),
    pinned_product_ids: uniqueTrimmed(20, 64).optional().default([]),
    hidden_product_ids: uniqueTrimmed(50, 64).optional().default([]),
    is_active: z.boolean().optional().default(true),
  })
  .strict()
  .refine(
    (data) => data.pinned_product_ids.length > 0 || data.hidden_product_ids.length > 0,
    "Provide at least one pinned or hidden product."
  )
  .refine(
    (data) => !data.pinned_product_ids.some((id) => data.hidden_product_ids.includes(id)),
    "A product can't be both pinned and hidden."
  )

export type VendorUpsertSearchOverrideType = z.infer<typeof VendorUpsertSearchOverride>

export const VendorSearchAnalyticsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  days: z.coerce.number().int().min(1).max(180).optional().default(30),
})

export type VendorSearchAnalyticsQueryType = z.infer<typeof VendorSearchAnalyticsQuery>

const trendingLabel = z.string().trim().min(2).max(40)

/** Pin a term to the trending list, or hide it. Saving an existing term switches its mode. */
export const VendorUpsertTrendingTerm = z
  .object({
    label: trendingLabel,
    mode: z.enum(["pinned", "hidden"]),
  })
  .strict()

export type VendorUpsertTrendingTermType = z.infer<typeof VendorUpsertTrendingTerm>

export const VendorUpdateTrendingTerm = z
  .object({
    label: trendingLabel.optional(),
    mode: z.enum(["pinned", "hidden"]).optional(),
    rank: z.number().int().min(0).max(10_000).optional(),
  })
  .strict()
  .refine((d) => d.label !== undefined || d.mode !== undefined || d.rank !== undefined, {
    message: "Nothing to update.",
  })

export type VendorUpdateTrendingTermType = z.infer<typeof VendorUpdateTrendingTerm>

/** Settings → Search → Try a search. */
export const VendorTrySearchQuery = z.object({
  q: z.string().trim().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
})

export type VendorTrySearchQueryType = z.infer<typeof VendorTrySearchQuery>
