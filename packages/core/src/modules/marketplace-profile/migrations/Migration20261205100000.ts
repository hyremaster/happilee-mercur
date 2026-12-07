import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261205100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "store_profile" add column if not exists "feature_overrides" jsonb null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "store_profile" drop column if exists "feature_overrides";`
    )
  }
}
