/** Refill reminders for walk-in chronic medicine buyers (refill-reminders plan, D-052..D-057). */

export enum RefillConsentMode {
  /** Anyone who hasn't opted out may get reminders (D-055). */
  OPT_OUT = "opt_out",
  OPT_IN = "opt_in",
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
  max_unanswered: number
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
  template_language: string
  halted_reason: string | null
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
}

export enum RefillDispatchStatus {
  /** Computed in dry run: never sent. */
  DRY_RUN = "dry_run",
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
