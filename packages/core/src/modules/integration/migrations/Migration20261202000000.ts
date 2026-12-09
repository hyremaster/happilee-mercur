import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261202000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "integration_sync_run" add column if not exists "details" jsonb null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "integration_sync_run" drop column if exists "details";`)
  }
}
