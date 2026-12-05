import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * Walk-in / POS bills staged from integration providers (D-051).
 */
export class Migration20261205000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "integration_external_sale" ("id" text not null, "seller_id" text not null, "provider_id" text not null, "external_id" text not null, "location_external_id" text not null, "document_number" text null, "kind" text not null, "bill_date" text not null, "billed_at" timestamptz null, "customer_code" text null, "customer_name" text null, "phone_e164" text null, "phone_status" text not null, "total_amount" numeric null, "raw_total_amount" jsonb null, "discount_amount" numeric null, "raw_discount_amount" jsonb null, "line_count" integer not null default 0, "attributes" jsonb null, "external_cursor" text null, "raw_hash" text not null, "last_seen_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "integration_external_sale_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_integration_external_sale_unique" ON "integration_external_sale" ("seller_id", "provider_id", "external_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_external_sale_phone" ON "integration_external_sale" ("seller_id", "provider_id", "phone_e164", "bill_date") WHERE deleted_at IS NULL AND phone_e164 IS NOT NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_external_sale_bill_date" ON "integration_external_sale" ("seller_id", "provider_id", "bill_date") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_external_sale_deleted_at" ON "integration_external_sale" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "integration_external_sale_line" ("id" text not null, "sale_id" text not null, "seller_id" text not null, "provider_id" text not null, "line_no" integer not null, "item_external_id" text not null, "item_name" text null, "quantity" real not null, "unit_price" numeric null, "raw_unit_price" jsonb null, "mrp" numeric null, "raw_mrp" jsonb null, "amount" numeric null, "raw_amount" jsonb null, "attributes" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "integration_external_sale_line_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_external_sale_line_sale_id" ON "integration_external_sale_line" ("sale_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_external_sale_line_item" ON "integration_external_sale_line" ("seller_id", "provider_id", "item_external_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_external_sale_line_deleted_at" ON "integration_external_sale_line" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "integration_external_sale_line" cascade;`)
    this.addSql(`drop table if exists "integration_external_sale" cascade;`)
  }
}
