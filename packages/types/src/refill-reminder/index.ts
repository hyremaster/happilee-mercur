/** Refill reminders for walk-in chronic medicine buyers (refill-reminders plan, D-052..D-057). */

export enum RefillConsentMode {
  /** Anyone who hasn't opted out may get reminders (D-055). */
  OPT_OUT = "opt_out",
  OPT_IN = "opt_in",
}

/**
 * Reminders for a medicine bought once (no second purchase to learn from):
 * the billed tablets are assumed to last at two dose rates, one reminder each.
 */
export enum RefillSinglePurchaseMode {
  OFF = "off",
  /** First reminder as if two a day, second as if one a day. */
  TWICE_THEN_ONCE_DAILY = "twice_then_once_daily",
  /** First reminder as if one a day, second at one and a half times that. */
  ONCE_DAILY_THEN_LATER = "once_daily_then_later",
}

/** Why an item on the chronic list stays off unless a pharmacist allows it. */
export enum RefillItemFlag {
  NARCOTIC_PSYCHIATRIC = "narcotic_psychiatric",
  SCHEDULED = "scheduled",
}

export enum RefillItemSource {
  IMPORT = "import",
  MANUAL = "manual",
}

export interface RefillReminderConfigDTO {
  id: string
  seller_id: string
  provider_id: string | null
  is_enabled: boolean
  dry_run: boolean
  consent_mode: RefillConsentMode
  lead_days: number
  consolidation_days: number
  cooldown_days: number
  lapse_after_days: number
  max_unanswered: number
  single_purchase_mode: RefillSinglePurchaseMode
  /** Fewest tablets on a single purchase for an estimated reminder. */
  single_purchase_min_quantity: number
  /** Estimated reminders wait for staff approval before they can be sent. */
  review_estimated: boolean
  min_cycle_days: number
  max_cycle_days: number
  lookback_days: number
  send_window_start_min: number
  send_window_end_min: number
  daily_send_cap: number
  excluded_attributes: Record<string, string[]>
  excluded_location_ids: string[]
  messaging_provider_id: string | null
  template_name: string | null
  /** Template for reminders estimated from a single purchase. Null: `template_name`. */
  estimated_template_name: string | null
  template_language: string
  halted_reason: string | null
  /** WhatsApp numbers (E.164) that get an alert when sending pauses itself. */
  alert_phones: string[]
  last_run: Record<string, unknown> | null
}

export interface RefillItemDTO {
  id: string
  seller_id: string
  provider_id: string
  item_external_id: string
  item_name: string
  group_key: string | null
  default_cycle_days: number | null
  is_active: boolean
  allow_sensitive: boolean
  flag: RefillItemFlag | null
  source: RefillItemSource
  note: string | null
  created_at: Date | string
  updated_at: Date | string
}

export enum RefillScheduleStatus {
  ACTIVE = "active",
  /** Stopped by unanswered reminders; a new purchase makes it active again. */
  PAUSED = "paused",
  STOPPED = "stopped",
}

export enum RefillScheduleConfidence {
  /** From two or more refills. */
  REPEAT = "repeat",
  /** One purchase and the item's default interval. */
  DEFAULT = "default",
  /** One purchase of tablets and an assumed dose (single-purchase reminders). */
  ESTIMATED = "estimated",
}

export enum RefillDispatchStatus {
  /** Computed in dry run: never sent. */
  DRY_RUN = "dry_run",
  /** Waiting for staff to approve before it can be sent (estimated reminders). */
  REVIEW = "review",
  PENDING = "pending",
  SENDING = "sending",
  SENT = "sent",
  DELIVERED = "delivered",
  READ = "read",
  FAILED = "failed",
  CANCELLED = "cancelled",
}

export enum RefillPreferenceStatus {
  UNKNOWN = "unknown",
  OPTED_IN = "opted_in",
  OPTED_OUT = "opted_out",
}
