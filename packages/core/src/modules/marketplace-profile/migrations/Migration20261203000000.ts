import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261203000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "store_delivery_area" add column if not exists "stock_location_id" text null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "store_delivery_area" drop column if exists "stock_location_id";`)
  }
}
