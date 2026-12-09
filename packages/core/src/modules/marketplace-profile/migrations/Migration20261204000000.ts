import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261204000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "serviceability_request" ("id" text not null, "seller_id" text not null, "postal_code" text not null, "latitude" double precision null, "longitude" double precision null, "customer_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "serviceability_request_pkey" primary key ("id"));`
    )
    this.addSql(
      `create index if not exists "IDX_serviceability_request_seller_created" on "serviceability_request" ("seller_id", "created_at") where "deleted_at" is null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "serviceability_request" cascade;`)
  }
}
