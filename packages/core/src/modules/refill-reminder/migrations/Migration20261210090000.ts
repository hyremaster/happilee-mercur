import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * Reminders for customers who bought a medicine once are on by default
 * (2 a day, then 1 a day). Only the column default changes: stores that
 * already saved their settings keep them.
 */
export class Migration20261210090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_reminder_config" alter column "single_purchase_mode" set default 'twice_then_once_daily';`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "refill_reminder_config" alter column "single_purchase_mode" set default 'off';`)
  }
}
