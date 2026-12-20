import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261219120000 extends Migration {

  override async up(): Promise<void> {
    // Branch access per store member: "all" branches (default, also for every
    // existing member) or only the stock locations listed in location_ids.
    this.addSql(`alter table if exists "seller_member" add column if not exists "location_access" text not null default 'all';`);
    this.addSql(`alter table if exists "seller_member" add column if not exists "location_ids" text[] null;`);
    this.addSql(`alter table if exists "member_invite" add column if not exists "location_access" text not null default 'all';`);
    this.addSql(`alter table if exists "member_invite" add column if not exists "location_ids" text[] null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller_member" drop column if exists "location_access";`);
    this.addSql(`alter table if exists "seller_member" drop column if exists "location_ids";`);
    this.addSql(`alter table if exists "member_invite" drop column if exists "location_access";`);
    this.addSql(`alter table if exists "member_invite" drop column if exists "location_ids";`);
  }

}
