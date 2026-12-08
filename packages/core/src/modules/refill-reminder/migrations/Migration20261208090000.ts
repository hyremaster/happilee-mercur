import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Refill reminders: the messaging integration reminders are sent through. */
export class Migration20261208090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_reminder_config" add column if not exists "messaging_provider_id" text null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "refill_reminder_config" drop column if exists "messaging_provider_id";`)
  }
}
