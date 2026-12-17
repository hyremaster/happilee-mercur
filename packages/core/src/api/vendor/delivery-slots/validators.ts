import { z } from "zod"
import { DeliverySlotType } from "@mercurjs/types"

const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Time must use HH:mm format.")
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.")

const slotWindowSchema = z
  .object({
    start_time: hhmm,
    end_time: hhmm,
    cutoff_minutes: z.number().int().min(0).default(0),
    capacity: z.number().int().min(0),
    type: z.nativeEnum(DeliverySlotType).default(DeliverySlotType.STANDARD),
  })
  .strict()

export type VendorUpsertSlotTemplateType = z.infer<typeof VendorUpsertSlotTemplate>
export const VendorUpsertSlotTemplate = z
  .object({
    weekday: z.number().int().min(0).max(6),
    start_time: hhmm,
    end_time: hhmm,
    cutoff_minutes: z.number().int().min(0).default(0),
    capacity: z.number().int().min(0),
    type: z.nativeEnum(DeliverySlotType).default(DeliverySlotType.STANDARD),
    is_active: z.boolean().default(true),
  })
  .strict()

export type VendorUpsertSlotOverrideType = z.infer<typeof VendorUpsertSlotOverride>
export const VendorUpsertSlotOverride = z
  .object({
    date: ymd,
    is_closed: z.boolean().default(false),
    capacity_override: z.number().int().min(0).nullable().optional(),
    windows: z.array(slotWindowSchema).nullable().optional(),
  })
  .strict()

export type VendorUpsertDeliveryChargeRuleType = z.infer<
  typeof VendorUpsertDeliveryChargeRule
>
export const VendorUpsertDeliveryChargeRule = z
  .object({
    base_amount: z.number().min(0),
    distance_tiers: z
      .array(
        z
          .object({
            up_to_km: z.number().positive(),
            amount: z.number().min(0),
          })
          .strict()
      )
      .default([]),
    free_above_subtotal: z.number().min(0).nullable().optional(),
    slot_type_surcharge: z
      .object({
        express: z.number().min(0).optional(),
        within_12h: z.number().min(0).optional(),
      })
      .strict()
      .default({}),
    is_active: z.boolean().default(true),
  })
  .strict()

export type VendorBatchSlotTemplatesType = z.infer<typeof VendorBatchSlotTemplates>
/** Save a branch's weekly slots in one go: upsert by weekday + start time, delete by id. */
export const VendorBatchSlotTemplates = z
  .object({
    upsert: z.array(VendorUpsertSlotTemplate).max(200).default([]),
    delete: z.array(z.string().min(1)).max(200).default([]),
  })
  .strict()
