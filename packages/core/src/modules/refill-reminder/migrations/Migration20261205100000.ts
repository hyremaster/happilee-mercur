import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Refill reminders: store settings and the chronic medicine list. */
export class Migration20261205100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "refill_reminder_config" ("id" text not null, "seller_id" text not null, "provider_id" text null, "is_enabled" boolean not null default false, "dry_run" boolean not null default true, "consent_mode" text check ("consent_mode" in ('opt_out', 'opt_in')) not null default 'opt_out', "lead_days" integer not null default 3, "consolidation_days" integer not null default 4, "cooldown_days" integer not null default 14, "max_unanswered" integer not null default 2, "min_cycle_days" integer not null default 7, "max_cycle_days" integer not null default 100, "lookback_days" integer not null default 180, "send_window_start_min" integer not null default 570, "send_window_end_min" integer not null default 1170, "daily_send_cap" integer not null default 200, "excluded_attributes" jsonb null, "excluded_location_ids" jsonb null, "template_name" text null, "template_language" text not null default 'en', "halted_reason" text null, "last_run" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refill_reminder_config_pkey" primary key ("id"));`
    )
    this.addSql(
      `create unique index if not exists "IDX_refill_reminder_config_seller_unique" on "refill_reminder_config" ("seller_id") where "deleted_at" is null;`
    )
    this.addSql(
      `create table if not exists "refill_item" ("id" text not null, "seller_id" text not null, "provider_id" text not null, "item_external_id" text not null, "item_name" text not null, "group_key" text null, "default_cycle_days" integer null, "is_active" boolean not null default true, "allow_sensitive" boolean not null default false, "flag" text check ("flag" in ('narcotic_psychiatric', 'scheduled')) null, "source" text check ("source" in ('import', 'manual')) not null default 'import', "note" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refill_item_pkey" primary key ("id"));`
    )
    this.addSql(
      `create unique index if not exists "IDX_refill_item_seller_provider_item_unique" on "refill_item" ("seller_id", "provider_id", "item_external_id") where "deleted_at" is null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "refill_item" cascade;`)
    this.addSql(`drop table if exists "refill_reminder_config" cascade;`)
  }
}
