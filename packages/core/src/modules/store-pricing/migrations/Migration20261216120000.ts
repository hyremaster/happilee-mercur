import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261216120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "managed_price_list" ("id" text not null, "seller_id" text not null, "price_list_id" text not null, "kind" text check ("kind" in ('offer', 'sale')) not null, "discount_type" text check ("discount_type" in ('percent', 'amount_off', 'fixed_price')) null, "discount_value" real null, "round_down" boolean not null default true, "include_unchanged" boolean not null default false, "product_ids" jsonb null, "mrp_snapshot" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "managed_price_list_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_managed_price_list_price_list_unique" ON "managed_price_list" ("price_list_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_managed_price_list_seller_kind" ON "managed_price_list" ("seller_id", "kind") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_managed_price_list_deleted_at" ON "managed_price_list" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "managed_price_list" cascade;`)
  }
}
