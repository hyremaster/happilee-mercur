import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261214000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "store_location_detail" add column if not exists "commerce_type" text check ("commerce_type" in ('local_delivery', 'ecommerce_shipping')) null, add column if not exists "fulfillment_methods" text[] null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "store_location_detail" drop column if exists "commerce_type", drop column if exists "fulfillment_methods";`
    )
  }
}
