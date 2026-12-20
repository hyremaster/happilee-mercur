import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261220100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "member_device_session" add column if not exists "push_token" text null;`)
    this.addSql(`alter table if exists "member_device_session" add column if not exists "push_token_updated_at" timestamptz null;`)
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_member_device_session_push_token" ON "member_device_session" ("push_token") WHERE deleted_at IS NULL AND push_token IS NOT NULL;`
    )
    this.addSql(
      `create table if not exists "member_notification_setting" ("id" text not null, "member_id" text not null, "seller_id" text not null, "new_orders" boolean not null default true, "order_updates" boolean not null default true, "quiet_hours_start" text null, "quiet_hours_end" text null, "timezone" text not null default 'Asia/Kolkata', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "member_notification_setting_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_member_notification_setting_member_seller" ON "member_notification_setting" ("member_id", "seller_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_member_notification_setting_seller_id" ON "member_notification_setting" ("seller_id") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "member_notification_setting" cascade;`)
    this.addSql(`drop index if exists "IDX_member_device_session_push_token";`)
    this.addSql(`alter table if exists "member_device_session" drop column if exists "push_token_updated_at";`)
    this.addSql(`alter table if exists "member_device_session" drop column if exists "push_token";`)
  }
}
