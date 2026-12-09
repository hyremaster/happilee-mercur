import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * Refill reminders for medicines bought once: settings, the `estimated`
 * schedule confidence and the `review` reminder status (held for staff).
 */
export class Migration20261209150000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_reminder_config" add column if not exists "single_purchase_mode" text check ("single_purchase_mode" in ('off', 'twice_then_once_daily', 'once_daily_then_later')) not null default 'off', add column if not exists "single_purchase_min_quantity" integer not null default 10, add column if not exists "review_estimated" boolean not null default true, add column if not exists "estimated_template_name" text null;`
    )
    this.addSql(`alter table if exists "refill_schedule" drop constraint if exists "refill_schedule_confidence_check";`)
    this.addSql(
      `alter table if exists "refill_schedule" add constraint "refill_schedule_confidence_check" check ("confidence" in ('repeat', 'default', 'estimated'));`
    )
    this.addSql(`alter table if exists "refill_dispatch" drop constraint if exists "refill_dispatch_status_check";`)
    this.addSql(
      `alter table if exists "refill_dispatch" add constraint "refill_dispatch_status_check" check ("status" in ('dry_run', 'review', 'pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'cancelled'));`
    )
    this.addSql(`drop index if exists "IDX_refill_dispatch_open_unique";`)
    this.addSql(
      `create unique index if not exists "IDX_refill_dispatch_open_unique" on "refill_dispatch" ("seller_id", "phone_e164") where "deleted_at" is null and "status" in ('dry_run', 'review', 'pending', 'sending');`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`update "refill_dispatch" set "status" = 'pending' where "status" = 'review';`)
    this.addSql(`drop index if exists "IDX_refill_dispatch_open_unique";`)
    this.addSql(
      `create unique index if not exists "IDX_refill_dispatch_open_unique" on "refill_dispatch" ("seller_id", "phone_e164") where "deleted_at" is null and "status" in ('dry_run', 'pending', 'sending');`
    )
    this.addSql(`alter table if exists "refill_dispatch" drop constraint if exists "refill_dispatch_status_check";`)
    this.addSql(
      `alter table if exists "refill_dispatch" add constraint "refill_dispatch_status_check" check ("status" in ('dry_run', 'pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'cancelled'));`
    )
    this.addSql(`delete from "refill_schedule" where "confidence" = 'estimated';`)
    this.addSql(`alter table if exists "refill_schedule" drop constraint if exists "refill_schedule_confidence_check";`)
    this.addSql(
      `alter table if exists "refill_schedule" add constraint "refill_schedule_confidence_check" check ("confidence" in ('repeat', 'default'));`
    )
    this.addSql(
      `alter table if exists "refill_reminder_config" drop column if exists "single_purchase_mode", drop column if exists "single_purchase_min_quantity", drop column if exists "review_estimated", drop column if exists "estimated_template_name";`
    )
  }
}
