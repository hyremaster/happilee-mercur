import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Refill reminders: when a sent reminder's delivery status was last checked. */
export class Migration20261208120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_dispatch" add column if not exists "status_checked_at" timestamptz null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "refill_dispatch" drop column if exists "status_checked_at";`)
  }
}
