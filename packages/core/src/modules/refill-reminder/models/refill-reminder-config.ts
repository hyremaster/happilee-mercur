import { model } from "@medusajs/framework/utils"
import { RefillConsentMode, RefillSinglePurchaseMode } from "@mercurjs/types"

/**
 * A store's refill reminder settings (one row per store, created on first
 * save). Reminders are off and in dry run until a person changes that; sending
 * is also gated by REFILL_REMINDER_SEND_ENABLED (D-056).
 *
 * Times of day are minutes after midnight in India (570 = 09:30).
 */
const RefillReminderConfig = model
  .define("RefillReminderConfig", {
    id: model.id({ prefix: "rrcfg" }).primaryKey(),
    seller_id: model.text(),
    /** The integration whose walk-in sales feed the reminders. */
    provider_id: model.text().nullable(),
    is_enabled: model.boolean().default(false),
    dry_run: model.boolean().default(true),
    consent_mode: model.enum(RefillConsentMode).default(RefillConsentMode.OPT_OUT),
    lead_days: model.number().default(3),
    consolidation_days: model.number().default(4),
    cooldown_days: model.number().default(14),
    /** Schedules overdue longer than this aren't reminded until the customer buys again (0: no limit). */
    lapse_after_days: model.number().default(30),
    max_unanswered: model.number().default(2),
    /** Reminders for medicines bought once, from an assumed dose (off by default). */
    single_purchase_mode: model.enum(RefillSinglePurchaseMode).default(RefillSinglePurchaseMode.TWICE_THEN_ONCE_DAILY),
    single_purchase_min_quantity: model.number().default(10),
    /** Estimated reminders wait for staff approval before they can be sent. */
    review_estimated: model.boolean().default(true),
    min_cycle_days: model.number().default(7),
    max_cycle_days: model.number().default(100),
    lookback_days: model.number().default(180),
    send_window_start_min: model.number().default(570),
    send_window_end_min: model.number().default(1170),
    daily_send_cap: model.number().default(200),
    /** Bills to leave out by provider attribute, e.g. `{ prefix: ["CR", "RR"] }`. */
    excluded_attributes: model.json().nullable(),
    excluded_location_ids: model.json().nullable(),
    /** The messaging integration reminders are sent through (e.g. WhatsApp). */
    messaging_provider_id: model.text().nullable(),
    template_name: model.text().nullable(),
    /** Template for estimated reminders (softer wording). Null: `template_name`. */
    estimated_template_name: model.text().nullable(),
    template_language: model.text().default("en"),
    /** Set when sending stops itself (e.g. the provider refuses the template). */
    halted_reason: model.text().nullable(),
    /** WhatsApp numbers (E.164) alerted when sending pauses itself; ops numbers come from env. */
    alert_phones: model.json().nullable(),
    last_run: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_refill_reminder_config_seller_unique",
      on: ["seller_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default RefillReminderConfig
