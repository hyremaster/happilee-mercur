import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Refill reminders: stop reminding schedules that are overdue too long. */
export class Migration20261209120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_reminder_config" add column if not exists "lapse_after_days" integer not null default 30;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "refill_reminder_config" drop column if exists "lapse_after_days";`)
  }
}
