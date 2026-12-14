import { z } from "zod"
import { RefillConsentMode, RefillSinglePurchaseMode } from "@mercurjs/types"

const days = (max: number) => z.number().int().min(0).max(max)
const minuteOfDay = z.number().int().min(0).max(24 * 60)
const cycleDays = z.number().int().min(7).max(365)

/** POST /vendor/refill-reminders/config: only the settings sent change. */
export type VendorUpdateRefillReminderConfigType = z.infer<typeof VendorUpdateRefillReminderConfig>
export const VendorUpdateRefillReminderConfig = z
  .object({
    provider_id: z.string().trim().min(1).max(100).nullable().optional(),
    is_enabled: z.boolean().optional(),
    dry_run: z.boolean().optional(),
    consent_mode: z.nativeEnum(RefillConsentMode).optional(),
    lead_days: days(30).optional(),
    consolidation_days: days(30).optional(),
    cooldown_days: days(180).optional(),
    lapse_after_days: days(365).optional(),
    max_unanswered: z.number().int().min(1).max(10).optional(),
    single_purchase_mode: z.nativeEnum(RefillSinglePurchaseMode).optional(),
    single_purchase_min_quantity: z.number().int().min(1).max(1000).optional(),
    review_estimated: z.boolean().optional(),
    min_cycle_days: z.number().int().min(1).max(365).optional(),
    max_cycle_days: z.number().int().min(1).max(365).optional(),
    lookback_days: z.number().int().min(30).max(730).optional(),
    send_window_start_min: minuteOfDay.optional(),
    send_window_end_min: minuteOfDay.optional(),
    daily_send_cap: z.number().int().min(1).max(100000).optional(),
    excluded_attributes: z.record(z.array(z.string().max(100)).max(100)).optional(),
    excluded_location_ids: z.array(z.string().max(100)).max(500).optional(),
    messaging_provider_id: z.string().trim().min(1).max(100).nullable().optional(),
    template_name: z.string().trim().max(200).nullable().optional(),
    estimated_template_name: z.string().trim().max(200).nullable().optional(),
    template_language: z.string().trim().min(2).max(10).optional(),
    /** Only null: resume sending after a halt, once the problem is fixed. */
    halted_reason: z.null().optional(),
    /** WhatsApp numbers alerted when sending pauses itself, as `+<country code><number>`. */
    alert_phones: z
      .array(z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Enter numbers as +<country code><number>, e.g. +919000000000."))
      .max(10)
      .transform((phones) => [...new Set(phones)])
      .optional(),
  })
  .strict()

/** POST /vendor/refill-reminders/items/import */
export type VendorImportRefillItemsType = z.infer<typeof VendorImportRefillItems>
export const VendorImportRefillItems = z
  .object({
    provider_id: z.string().trim().min(1).max(100),
    /** merge: add and update. replace: also turn off listed items left out. */
    mode: z.enum(["merge", "replace"]),
    rows: z
      .array(
        z
          .object({
            item_external_id: z.string().trim().min(1).max(100),
            group_key: z.string().trim().min(1).max(100).nullable().optional(),
            default_cycle_days: cycleDays.nullable().optional(),
            note: z.string().trim().max(500).nullable().optional(),
          })
          .strict()
      )
      .min(1)
      .max(20000),
  })
  .strict()

/** POST /vendor/refill-reminders/items/:id */
export type VendorUpdateRefillItemType = z.infer<typeof VendorUpdateRefillItem>
export const VendorUpdateRefillItem = z
  .object({
    is_active: z.boolean().optional(),
    allow_sensitive: z.boolean().optional(),
    group_key: z.string().trim().min(1).max(100).nullable().optional(),
    default_cycle_days: cycleDays.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict()

/** GET /vendor/refill-reminders/items */
export const VendorListRefillItemsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  flagged: z.enum(["true", "false"]).optional(),
  is_active: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

/** GET /vendor/refill-reminders/dispatches. `open`: not yet sent (dry run, review, pending, sending). */
export const VendorListRefillDispatchesQuery = z.object({
  status: z
    .enum(["open", "all", "dry_run", "review", "pending", "sending", "sent", "delivered", "read", "failed", "cancelled"])
    .default("open"),
  location: z.string().trim().min(1).max(100).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})
