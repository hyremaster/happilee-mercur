import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261204120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "delivery_charge_rule" ("id" text not null, "seller_id" text not null, "base_amount" integer not null default 0, "distance_tiers" jsonb null, "free_above_subtotal" integer null, "slot_type_surcharge" jsonb null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "delivery_charge_rule_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_delivery_charge_rule_seller_id_unique" ON "delivery_charge_rule" ("seller_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_delivery_charge_rule_deleted_at" ON "delivery_charge_rule" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "delivery_charge_rule" cascade;`)
  }
}
