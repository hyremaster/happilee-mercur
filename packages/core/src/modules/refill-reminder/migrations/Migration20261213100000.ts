import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * Refill reminders go out as one messaging-provider broadcast per run. A
 * reminder sent that way keeps the broadcast's id and idempotency key (it has
 * no per-message id). New nullable columns only.
 */
export class Migration20261213100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_dispatch" add column if not exists "provider_broadcast_id" text null, add column if not exists "broadcast_key" text null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "refill_dispatch" drop column if exists "provider_broadcast_id", drop column if exists "broadcast_key";`
    )
  }
}
