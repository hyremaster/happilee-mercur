import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261204100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "order_extension" add column if not exists "slot_key" text null, add column if not exists "slot_start" timestamptz null, add column if not exists "slot_end" timestamptz null, add column if not exists "promise_type" text null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "order_extension" drop column if exists "slot_key", drop column if exists "slot_start", drop column if exists "slot_end", drop column if exists "promise_type";`
    )
  }
}
