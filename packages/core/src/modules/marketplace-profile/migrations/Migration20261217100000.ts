import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261217100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "store_location_detail" add column if not exists "orders_paused" boolean not null default false, add column if not exists "orders_paused_until" timestamptz null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "store_location_detail" drop column if exists "orders_paused", drop column if exists "orders_paused_until";`
    )
  }
}
