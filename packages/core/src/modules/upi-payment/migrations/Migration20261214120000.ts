import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261214120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "upi_checkout" ("id" text not null, "cart_id" text not null, "customer_id" text not null, "seller_id" text not null, "payment_session_id" text not null, "razorpay_order_id" text not null, "key_id" text not null, "amount" integer not null, "currency_code" text not null, "email" text not null, "contact" text not null, "status" text check ("status" in ('active', 'completed', 'completion_failed', 'amount_mismatch', 'cancelled', 'expired')) not null default 'active', "captured_payment_id" text null, "order_group_id" text null, "completion_attempts" integer not null default 0, "last_error" text null, "last_intent_at" timestamptz not null, "last_reconciled_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "upi_checkout_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_upi_checkout_cart_id_unique" ON "upi_checkout" ("cart_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_upi_checkout_razorpay_order_id" ON "upi_checkout" ("razorpay_order_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_upi_checkout_status" ON "upi_checkout" ("status", "last_reconciled_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_upi_checkout_deleted_at" ON "upi_checkout" ("deleted_at") WHERE deleted_at IS NULL;`
    )

    this.addSql(
      `create table if not exists "upi_payment_attempt" ("id" text not null, "checkout_id" text not null, "customer_id" text not null, "razorpay_payment_id" text null, "provider" text null, "intent_url" text null, "status" text check ("status" in ('initiated', 'created', 'captured', 'failed', 'refund_required')) not null default 'initiated', "error_code" text null, "error_description" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "upi_payment_attempt_pkey" primary key ("id"));`
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_upi_payment_attempt_payment_id_unique" ON "upi_payment_attempt" ("razorpay_payment_id") WHERE razorpay_payment_id IS NOT NULL AND deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_upi_payment_attempt_checkout_id" ON "upi_payment_attempt" ("checkout_id") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_upi_payment_attempt_customer_created" ON "upi_payment_attempt" ("customer_id", "created_at") WHERE deleted_at IS NULL;`
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_upi_payment_attempt_deleted_at" ON "upi_payment_attempt" ("deleted_at") WHERE deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "upi_payment_attempt" cascade;`)
    this.addSql(`drop table if exists "upi_checkout" cascade;`)
  }
}
