import {
  MegaMenuMode,
  MegaMenuSourceType,
  MegaMenuTargetType,
} from "@mercurjs/types"
import { z } from "zod"

const MegaMenuItemValidator = z
  .object({
    target_type: z.nativeEnum(MegaMenuTargetType),
    target_id: z.string().min(1).nullable().optional(),
    label_override: z.string().min(1).max(160).nullable().optional(),
    href_override: z.string().min(1).max(500).nullable().optional(),
    rank: z.number().int().min(0).optional(),
  })
  .strict()

const MegaMenuSectionValidator = z
  .object({
    title: z.string().min(1).max(160),
    source_type: z.nativeEnum(MegaMenuSourceType),
    attribute_handle: z.string().min(1).max(120).nullable().optional(),
    mode: z.nativeEnum(MegaMenuMode).optional(),
    max_items: z.number().int().min(1).max(50).optional(),
    show_view_all: z.boolean().optional(),
    rank: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    items: z.array(MegaMenuItemValidator).optional(),
  })
  .strict()

export const VendorUpsertCategoryMerchandising = z
  .object({
    nav_label: z.string().min(1).max(120).nullable().optional(),
    show_in_nav: z.boolean().optional(),
    show_in_home_tiles: z.boolean().optional(),
    nav_rank: z.number().int().min(0).optional(),
    tile_image_url: z.string().url().nullable().optional(),
    mega_image_url: z.string().url().nullable().optional(),
    accent_tint: z
      .string()
      .regex(/^#[0-9A-Fa-f]{3,8}$/, "accent_tint must be a valid hex color")
      .nullable()
      .optional(),
    mega_cta_url: z.string().min(1).max(500).nullable().optional(),
    metadata: z.record(z.unknown()).nullable().optional(),
    sections: z.array(MegaMenuSectionValidator).optional(),
  })
  .strict()

export type VendorUpsertCategoryMerchandisingType = z.infer<
  typeof VendorUpsertCategoryMerchandising
>
