import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261207120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "storefront_section" ("id" text not null, "seller_id" text not null, "page_slug" text not null default 'home', "type" text check ("type" in ('hero_banner', 'promo_banner', 'category_tiles', 'attribute_tiles', 'brand_strip', 'product_rail')) not null, "title" text null, "subtitle" text null, "see_all_url" text null, "config" jsonb not null default '{}', "rank" integer not null default 0, "is_active" boolean not null default true, "starts_at" timestamptz null, "ends_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_section_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_storefront_section_seller_page_rank" ON "storefront_section" ("seller_id", "page_slug", "rank") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_storefront_section_seller_page_active" ON "storefront_section" ("seller_id", "page_slug", "is_active") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_storefront_section_deleted_at" ON "storefront_section" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_section" cascade;`)
  }
}
