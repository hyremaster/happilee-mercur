import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261210100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "search_synonym" ("id" text not null, "seller_id" text not null, "synonym_key" text not null, "root" text null, "terms" jsonb not null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "search_synonym_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_search_synonym_seller_key_unique" ON "search_synonym" ("seller_id", "synonym_key") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_search_synonym_seller_active" ON "search_synonym" ("seller_id", "is_active") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "search_override" ("id" text not null, "seller_id" text not null, "name" text not null, "query" text not null, "match_type" text not null default 'exact', "pinned_product_ids" jsonb not null default '[]'::jsonb, "hidden_product_ids" jsonb not null default '[]'::jsonb, "filter_by" text null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "search_override_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_search_override_seller_name_unique" ON "search_override" ("seller_id", "name") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_search_override_seller_active" ON "search_override" ("seller_id", "is_active") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "search_override" cascade;`)
    this.addSql(`drop table if exists "search_synonym" cascade;`)
  }
}
