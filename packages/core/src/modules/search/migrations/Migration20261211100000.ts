import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261211100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "search_query_stat" ("id" text not null, "seller_id" text not null, "query" text not null, "day" text not null, "search_count" integer not null default 0, "nohit_count" integer not null default 0, "last_searched_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "search_query_stat_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_search_query_stat_seller_query_day_unique" ON "search_query_stat" ("seller_id", "query", "day");`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_search_query_stat_seller_day" ON "search_query_stat" ("seller_id", "day");`
    )
    // Overrides no longer accept raw Typesense filters; clear any saved ones.
    this.addSql(`update "search_override" set "filter_by" = null where "filter_by" is not null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "search_query_stat" cascade;`)
  }
}
