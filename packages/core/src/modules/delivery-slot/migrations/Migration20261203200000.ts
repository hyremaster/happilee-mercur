import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261203200000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "slot_template" ("id" text not null, "stock_location_id" text not null, "weekday" integer not null, "start_time" text not null, "end_time" text not null, "cutoff_minutes" integer not null default 0, "capacity" integer not null, "type" text check ("type" in ('standard', 'express')) not null default 'standard', "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "slot_template_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_slot_template_location_weekday_start_unique" ON "slot_template" ("stock_location_id", "weekday", "start_time") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_template_location_weekday" ON "slot_template" ("stock_location_id", "weekday") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_template_deleted_at" ON "slot_template" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "slot_override" ("id" text not null, "stock_location_id" text not null, "date" text not null, "is_closed" boolean not null default false, "capacity_override" integer null, "windows" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "slot_override_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_slot_override_location_date_unique" ON "slot_override" ("stock_location_id", "date") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_override_deleted_at" ON "slot_override" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "slot_hold" ("id" text not null, "slot_key" text not null, "stock_location_id" text not null, "cart_id" text not null, "starts_at" timestamptz null, "ends_at" timestamptz null, "promise_type" text check ("promise_type" in ('slot', 'within_12h')) not null default 'slot', "expires_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "slot_hold_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_slot_hold_cart_id_unique" ON "slot_hold" ("cart_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_hold_slot_key_expires" ON "slot_hold" ("slot_key", "expires_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_hold_expires_at" ON "slot_hold" ("expires_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_hold_deleted_at" ON "slot_hold" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "slot_booking" ("id" text not null, "slot_key" text not null, "order_id" text not null, "stock_location_id" text not null, "starts_at" timestamptz not null, "ends_at" timestamptz not null, "promise_type" text check ("promise_type" in ('slot', 'within_12h')) not null default 'slot', "status" text check ("status" in ('booked', 'released')) not null default 'booked', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "slot_booking_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_slot_booking_order_id_unique" ON "slot_booking" ("order_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_booking_slot_key_status" ON "slot_booking" ("slot_key", "status") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_booking_location_starts" ON "slot_booking" ("stock_location_id", "starts_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_booking_deleted_at" ON "slot_booking" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "slot_booking" cascade;`)
    this.addSql(`drop table if exists "slot_hold" cascade;`)
    this.addSql(`drop table if exists "slot_override" cascade;`)
    this.addSql(`drop table if exists "slot_template" cascade;`)
  }
}
