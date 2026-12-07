import {
  ProductRailSort,
  ProductRailSource,
  StorefrontSectionType,
} from "@mercurjs/types"
import { z } from "zod"

const isoTimestampSchema = z
  .union([z.string().min(1), z.date()])
  .nullable()
  .optional()

const BannerConfigSchema = z
  .object({
    image_url: z.string().url().nullable().optional(),
    mobile_image_url: z.string().url().nullable().optional(),
    cta_label: z.string().max(120).nullable().optional(),
    cta_url: z.string().max(500).nullable().optional(),
    accent_tint: z
      .string()
      .regex(/^#[0-9A-Fa-f]{3,8}$/, "accent_tint must be a valid hex color")
      .nullable()
      .optional(),
    badge_text: z.string().max(80).nullable().optional(),
  })
  .strict()

const CategoryTilesConfigSchema = z
  .object({
    category_ids: z.array(z.string().min(1)).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    only_home_tiles: z.boolean().optional(),
  })
  .strict()

const AttributeTilesConfigSchema = z
  .object({
    attribute_handle: z.string().min(1).max(120),
    possible_value_ids: z.array(z.string().min(1)).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict()

const BrandStripConfigSchema = z
  .object({
    brand_ids: z.array(z.string().min(1)).optional(),
    featured_only: z.boolean().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict()

const ProductRailConfigSchema = z
  .object({
    source: z.nativeEnum(ProductRailSource),
    category_id: z.string().min(1).nullable().optional(),
    collection_id: z.string().min(1).nullable().optional(),
    tag_id: z.string().min(1).nullable().optional(),
    brand_id: z.string().min(1).nullable().optional(),
    attribute_handle: z.string().min(1).max(120).nullable().optional(),
    attribute_value: z.string().min(1).max(200).nullable().optional(),
    product_ids: z.array(z.string().min(1)).optional(),
    sort: z.nativeEnum(ProductRailSort).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    show_countdown: z.boolean().optional(),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    if (cfg.source === ProductRailSource.CATEGORY && !cfg.category_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["category_id"],
        message: "category_id is required when source is 'category'",
      })
    } else if (
      cfg.source === ProductRailSource.COLLECTION &&
      !cfg.collection_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["collection_id"],
        message: "collection_id is required when source is 'collection'",
      })
    } else if (cfg.source === ProductRailSource.TAG && !cfg.tag_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tag_id"],
        message: "tag_id is required when source is 'tag'",
      })
    } else if (cfg.source === ProductRailSource.BRAND && !cfg.brand_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["brand_id"],
        message: "brand_id is required when source is 'brand'",
      })
    } else if (
      cfg.source === ProductRailSource.ATTRIBUTE &&
      (!cfg.attribute_handle || !cfg.attribute_value)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attribute_handle"],
        message:
          "attribute_handle and attribute_value are required when source is 'attribute'",
      })
    } else if (
      cfg.source === ProductRailSource.MANUAL &&
      (!cfg.product_ids || cfg.product_ids.length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["product_ids"],
        message: "product_ids must be non-empty when source is 'manual'",
      })
    }
  })

function validateConfigForType(
  type: StorefrontSectionType,
  config: Record<string, unknown> | undefined,
  ctx: z.RefinementCtx
): void {
  const payload = config ?? {}
  let res: z.SafeParseReturnType<unknown, unknown>
  switch (type) {
    case StorefrontSectionType.HERO_BANNER:
    case StorefrontSectionType.PROMO_BANNER:
      res = BannerConfigSchema.safeParse(payload)
      break
    case StorefrontSectionType.CATEGORY_TILES:
      res = CategoryTilesConfigSchema.safeParse(payload)
      break
    case StorefrontSectionType.ATTRIBUTE_TILES:
      res = AttributeTilesConfigSchema.safeParse(payload)
      break
    case StorefrontSectionType.BRAND_STRIP:
      res = BrandStripConfigSchema.safeParse(payload)
      break
    case StorefrontSectionType.PRODUCT_RAIL:
      res = ProductRailConfigSchema.safeParse(payload)
      break
    default:
      return
  }
  if (!res.success) {
    for (const issue of res.error.issues) {
      ctx.addIssue({
        ...issue,
        path: ["config", ...issue.path],
      })
    }
  }
}

export const VendorCreatePageSection = z
  .object({
    type: z.nativeEnum(StorefrontSectionType),
    title: z.string().max(160).nullable().optional(),
    subtitle: z.string().max(400).nullable().optional(),
    see_all_url: z.string().max(500).nullable().optional(),
    config: z.record(z.unknown()).optional(),
    rank: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    starts_at: isoTimestampSchema,
    ends_at: isoTimestampSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    validateConfigForType(data.type, data.config, ctx)
  })
export type VendorCreatePageSectionType = z.infer<
  typeof VendorCreatePageSection
>

export const VendorUpdatePageSection = z
  .object({
    type: z.nativeEnum(StorefrontSectionType).optional(),
    title: z.string().max(160).nullable().optional(),
    subtitle: z.string().max(400).nullable().optional(),
    see_all_url: z.string().max(500).nullable().optional(),
    config: z.record(z.unknown()).optional(),
    rank: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    starts_at: isoTimestampSchema,
    ends_at: isoTimestampSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.type && data.config !== undefined) {
      validateConfigForType(data.type, data.config, ctx)
    }
  })
export type VendorUpdatePageSectionType = z.infer<
  typeof VendorUpdatePageSection
>

export const VendorReorderPageSections = z
  .object({
    section_ids: z.array(z.string().min(1)).min(1),
  })
  .strict()
export type VendorReorderPageSectionsType = z.infer<
  typeof VendorReorderPageSections
>
