import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * WhatsApp numbers a store wants alerted when refill reminder sending pauses
 * itself (e.g. the template turned Marketing). A new nullable column only.
 */
export class Migration20261214150000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "refill_reminder_config" add column if not exists "alert_phones" jsonb null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "refill_reminder_config" drop column if exists "alert_phones";`)
  }
}
