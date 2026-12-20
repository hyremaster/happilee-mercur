import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261220000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "member_device_session" ("id" text not null, "member_id" text not null, "auth_identity_id" text not null, "device_name" text null, "platform" text null, "app_version" text null, "refresh_token_hash" text not null, "previous_refresh_token_hash" text null, "last_used_at" timestamptz not null, "expires_at" timestamptz not null, "absolute_expires_at" timestamptz not null, "revoked_at" timestamptz null, "revoked_reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "member_device_session_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_member_device_session_member_id" ON "member_device_session" ("member_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_member_device_session_auth_identity_id" ON "member_device_session" ("auth_identity_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_member_device_session_deleted_at" ON "member_device_session" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "member_device_session" cascade;`)
  }
}
