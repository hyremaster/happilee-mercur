import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261109000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "integration_category_rule" ("id" text not null, "seller_id" text not null, "provider_id" text not null, "source_field" text not null, "source_value" text not null, "category_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "integration_category_rule_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_integration_category_rule_deleted_at" ON "integration_category_rule" ("deleted_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_integration_category_rule_unique" ON "integration_category_rule" ("seller_id", "provider_id", "source_field", "source_value") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `alter table if exists "integration_external_item" add column if not exists "synced_attributes" jsonb null, add column if not exists "synced_category_ids" jsonb null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "integration_category_rule" cascade;`)
    this.addSql(
      `alter table if exists "integration_external_item" drop column if exists "synced_attributes", drop column if exists "synced_category_ids";`
    )
  }
}
