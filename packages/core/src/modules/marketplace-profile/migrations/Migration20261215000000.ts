import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261215000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "stock_subscription" ("id" text not null, "seller_id" text not null, "customer_id" text null, "phone" text not null, "product_id" text not null, "variant_id" text null, "stock_location_id" text null, "status" text not null default 'active', "notified_at" timestamptz null, "provider_message_id" text null, "last_error" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "stock_subscription_pkey" primary key ("id"));`
    )
    this.addSql(
      `create index if not exists "IDX_stock_subscription_restock_lookup" on "stock_subscription" ("seller_id", "status", "product_id", "stock_location_id") where "deleted_at" is null;`
    )
    this.addSql(
      `create index if not exists "IDX_stock_subscription_customer" on "stock_subscription" ("seller_id", "customer_id", "status") where "deleted_at" is null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "stock_subscription" cascade;`)
  }
}
