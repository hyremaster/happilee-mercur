import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261204110000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "store_location_detail" add column if not exists "is_online_enabled" boolean not null default true, add column if not exists "opening_hours" jsonb null, add column if not exists "timezone" text not null default 'Asia/Kolkata', add column if not exists "prep_minutes" integer not null default 45, add column if not exists "location_kind" text not null default 'store', add column if not exists "within12h_capacity" integer null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "store_location_detail" drop column if exists "is_online_enabled", drop column if exists "opening_hours", drop column if exists "timezone", drop column if exists "prep_minutes", drop column if exists "location_kind", drop column if exists "within12h_capacity";`
    )
  }
}
