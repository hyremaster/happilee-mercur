import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Refill reminders: schedules, dispatches and customer reminder preferences. */
export class Migration20261207093000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "refill_schedule" ("id" text not null, "seller_id" text not null, "phone_e164" text not null, "patient_key" text not null, "group_key" text not null, "item_external_ids" jsonb not null, "last_location_external_id" text null, "last_purchased_on" text not null, "last_quantity" real not null, "events" integer not null, "cycle_days" integer not null, "confidence" text check ("confidence" in ('repeat', 'default')) not null, "next_due_on" text not null, "unanswered" integer not null default 0, "status" text check ("status" in ('active', 'paused', 'stopped')) not null default 'active', "paused_reason" text null, "snoozed_until" text null, "last_skip_reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refill_schedule_pkey" primary key ("id"));`
    )
    this.addSql(
      `create unique index if not exists "IDX_refill_schedule_unique" on "refill_schedule" ("seller_id", "phone_e164", "patient_key", "group_key") where "deleted_at" is null;`
    )
    this.addSql(
      `create index if not exists "IDX_refill_schedule_due" on "refill_schedule" ("seller_id", "next_due_on") where "deleted_at" is null;`
    )
    this.addSql(
      `create table if not exists "refill_dispatch" ("id" text not null, "seller_id" text not null, "phone_e164" text not null, "greeting_name" text not null, "location_external_id" text null, "schedule_ids" jsonb not null, "items" jsonb not null, "due_on" text not null, "status" text check ("status" in ('dry_run', 'pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'cancelled')) not null, "cancel_reason" text null, "provider_id" text null, "provider_message_id" text null, "attempts" integer not null default 0, "next_attempt_at" timestamptz null, "last_error" text null, "sent_at" timestamptz null, "reply" text null, "replied_at" timestamptz null, "staff_status" text null, "staff_note" text null, "converted_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refill_dispatch_pkey" primary key ("id"));`
    )
    this.addSql(
      `create unique index if not exists "IDX_refill_dispatch_open_unique" on "refill_dispatch" ("seller_id", "phone_e164") where "deleted_at" is null and "status" in ('dry_run', 'pending', 'sending');`
    )
    this.addSql(
      `create index if not exists "IDX_refill_dispatch_seller_status" on "refill_dispatch" ("seller_id", "status") where "deleted_at" is null;`
    )
    this.addSql(
      `create table if not exists "customer_reminder_preference" ("id" text not null, "seller_id" text not null, "phone_e164" text not null, "status" text check ("status" in ('unknown', 'opted_in', 'opted_out')) not null default 'unknown', "source" text null, "opted_in_at" timestamptz null, "opted_out_at" timestamptz null, "snoozed_until" text null, "is_unreachable" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "customer_reminder_preference_pkey" primary key ("id"));`
    )
    this.addSql(
      `create unique index if not exists "IDX_customer_reminder_preference_unique" on "customer_reminder_preference" ("seller_id", "phone_e164") where "deleted_at" is null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "customer_reminder_preference" cascade;`)
    this.addSql(`drop table if exists "refill_dispatch" cascade;`)
    this.addSql(`drop table if exists "refill_schedule" cascade;`)
  }
}
