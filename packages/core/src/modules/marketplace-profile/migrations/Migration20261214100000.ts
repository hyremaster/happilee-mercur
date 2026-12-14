import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261214100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      alter table if exists "store_delivery_area"
        alter column "area_sense_id" drop not null,
        add column if not exists "area_type" text check ("area_type" in ('radius', 'polygon', 'pincodes', 'all')) null,
        add column if not exists "is_active" boolean not null default true,
        add column if not exists "center_lat" double precision null,
        add column if not exists "center_lng" double precision null,
        add column if not exists "radius_km" double precision null,
        add column if not exists "polygon" jsonb null,
        add column if not exists "postal_codes" text[] null;
    `)
    this.addSql(`drop index if exists "IDX_store_delivery_area_seller_area_unique";`)
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_store_delivery_area_seller_area_unique" ON "store_delivery_area" ("seller_id", "area_sense_id") WHERE area_sense_id IS NOT NULL AND deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_store_delivery_area_seller_location" ON "store_delivery_area" ("seller_id", "stock_location_id") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_store_delivery_area_seller_location";`)
    this.addSql(`drop index if exists "IDX_store_delivery_area_seller_area_unique";`)
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_store_delivery_area_seller_area_unique" ON "store_delivery_area" ("seller_id", "area_sense_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(`
      alter table if exists "store_delivery_area"
        drop column if exists "area_type",
        drop column if exists "is_active",
        drop column if exists "center_lat",
        drop column if exists "center_lng",
        drop column if exists "radius_km",
        drop column if exists "polygon",
        drop column if exists "postal_codes";
    `)
  }
}
