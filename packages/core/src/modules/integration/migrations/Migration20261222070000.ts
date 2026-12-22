import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222070000 extends Migration {

  override async up(): Promise<void> {
    // Price lookups find synced items by variant; without this they read the whole table.
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_integration_external_item_variant" ON "integration_external_item" ("variant_id") WHERE deleted_at IS NULL AND variant_id IS NOT NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_integration_external_item_variant";`);
  }

}
