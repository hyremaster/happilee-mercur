import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261220140000 extends Migration {

  override async up(): Promise<void> {
    // When each member last used the panel in a store, for "Last active".
    this.addSql(`alter table if exists "seller_member" add column if not exists "last_seen_at" timestamptz null;`);

    // Team activity log (Settings › Users › Activity).
    this.addSql(`create table if not exists "member_activity" ("id" text not null, "seller_id" text not null, "actor_member_id" text null, "actor_label" text null, "action" text not null, "subject_label" text null, "details" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "member_activity_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_member_activity_seller_id_created_at" ON "member_activity" ("seller_id", "created_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_member_activity_deleted_at" ON "member_activity" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "member_activity" cascade;`);
    this.addSql(`alter table if exists "seller_member" drop column if exists "last_seen_at";`);
  }

}
