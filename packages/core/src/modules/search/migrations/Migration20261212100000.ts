import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "search_trend_signal" ("id" text not null, "seller_id" text not null, "session_hash" text not null, "term_key" text not null, "label" text not null, "day" text not null, "action" text not null default 'click', "product_id" text not null, "is_sensitive" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "search_trend_signal_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_search_trend_signal_unique" ON "search_trend_signal" ("seller_id", "session_hash", "term_key", "day");`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_search_trend_signal_seller_day" ON "search_trend_signal" ("seller_id", "day");`
    )
    this.addSql(
      `create table if not exists "search_trending_term" ("id" text not null, "seller_id" text not null, "label" text not null, "term_key" text not null, "mode" text check ("mode" in ('pinned', 'hidden')) not null, "rank" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "search_trending_term_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_search_trending_term_seller_key_unique" ON "search_trending_term" ("seller_id", "term_key") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "search_trend_signal" cascade;`)
    this.addSql(`drop table if exists "search_trending_term" cascade;`)
  }
}
