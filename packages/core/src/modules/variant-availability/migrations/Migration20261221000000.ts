import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261221000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "variant_location_availability" ("id" text not null, "variant_id" text not null, "stock_location_id" text not null, "unavailable_until" timestamptz null, "changed_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "variant_location_availability_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_variant_location_availability_variant_location" ON "variant_location_availability" ("variant_id", "stock_location_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_variant_location_availability_location" ON "variant_location_availability" ("stock_location_id") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "variant_location_availability" cascade;`)
  }
}
