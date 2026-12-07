import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261205120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "category_merchandising" ("id" text not null, "seller_id" text not null, "product_category_id" text not null, "nav_label" text null, "show_in_nav" boolean not null default true, "show_in_home_tiles" boolean not null default true, "nav_rank" integer not null default 0, "tile_image_url" text null, "mega_image_url" text null, "accent_tint" text null, "mega_cta_url" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "category_merchandising_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_cat_merch_seller_category_unique" ON "category_merchandising" ("seller_id", "product_category_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_cat_merch_seller_nav_rank" ON "category_merchandising" ("seller_id", "show_in_nav", "nav_rank") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_cat_merch_deleted_at" ON "category_merchandising" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "mega_menu_section" ("id" text not null, "title" text not null, "source_type" text check ("source_type" in ('subcategories', 'brands', 'attribute_values', 'custom_links')) not null, "attribute_handle" text null, "mode" text check ("mode" in ('curated', 'auto')) not null default 'curated', "max_items" integer not null default 8, "show_view_all" boolean not null default false, "rank" integer not null default 0, "is_active" boolean not null default true, "category_merchandising_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mega_menu_section_pkey" primary key ("id"));`
    )
    this.addSql(
      `alter table if exists "mega_menu_section" add constraint "mega_menu_section_category_merchandising_id_foreign" foreign key ("category_merchandising_id") references "category_merchandising" ("id") on update cascade on delete cascade;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_mega_menu_section_cat_rank" ON "mega_menu_section" ("category_merchandising_id", "rank") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_mega_menu_section_deleted_at" ON "mega_menu_section" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "mega_menu_item" ("id" text not null, "target_type" text check ("target_type" in ('category', 'brand', 'attribute_value', 'url')) not null, "target_id" text null, "label_override" text null, "href_override" text null, "rank" integer not null default 0, "section_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "mega_menu_item_pkey" primary key ("id"));`
    )
    this.addSql(
      `alter table if exists "mega_menu_item" add constraint "mega_menu_item_section_id_foreign" foreign key ("section_id") references "mega_menu_section" ("id") on update cascade on delete cascade;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_mega_menu_item_section_rank" ON "mega_menu_item" ("section_id", "rank") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_mega_menu_item_deleted_at" ON "mega_menu_item" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "mega_menu_item" cascade;`)
    this.addSql(`drop table if exists "mega_menu_section" cascade;`)
    this.addSql(`drop table if exists "category_merchandising" cascade;`)
  }
}
