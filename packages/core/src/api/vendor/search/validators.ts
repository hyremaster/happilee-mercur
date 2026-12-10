import { z } from "zod"

export const VendorUpsertSearchSynonym = z
  .object({
    synonym_key: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9_-]+$/, "synonym_key may only contain letters, numbers, hyphens, and underscores"),
    root: z.string().trim().min(1).max(100).nullable().optional(),
    terms: z.array(z.string().trim().min(1).max(100)).min(1).max(30),
    is_active: z.boolean().optional().default(true),
  })
  .refine(
    (data) => Boolean(data.root) || data.terms.length >= 2,
    "Multi-way synonyms require at least 2 terms (or specify a root for a one-way synonym)."
  )

export type VendorUpsertSearchSynonymType = z.infer<typeof VendorUpsertSearchSynonym>

export const VendorUpsertSearchOverride = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9_-]+$/, "name may only contain letters, numbers, hyphens, and underscores"),
    query: z.string().trim().min(1).max(120),
    match_type: z.enum(["exact", "contains"]).optional().default("exact"),
    pinned_product_ids: z.array(z.string().trim().min(1)).max(20).optional().default([]),
    hidden_product_ids: z.array(z.string().trim().min(1)).max(50).optional().default([]),
    filter_by: z.string().trim().max(300).nullable().optional(),
    is_active: z.boolean().optional().default(true),
  })
  .refine(
    (data) =>
      data.pinned_product_ids.length > 0 ||
      data.hidden_product_ids.length > 0 ||
      Boolean(data.filter_by),
    "Provide at least one pinned product, hidden product, or filter_by rule."
  )

export type VendorUpsertSearchOverrideType = z.infer<typeof VendorUpsertSearchOverride>
