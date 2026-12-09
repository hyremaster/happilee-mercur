import { model } from "@medusajs/framework/utils"
import { RefillItemFlag, RefillItemSource } from "@mercurjs/types"

/**
 * An item on a store's chronic medicine list (D-052): only these get refill
 * reminders. Points at a provider item by its external id; names are copied
 * at import for the panel. Pharmacist decisions live here, apart from the
 * synced catalogue, so a sync never changes them.
 */
const RefillItem = model
  .define("RefillItem", {
    id: model.id({ prefix: "rritem" }).primaryKey(),
    seller_id: model.text(),
    provider_id: model.text(),
    item_external_id: model.text(),
    item_name: model.text(),
    /** Items with the same key count as one medicine (brands of one composition). Null: the item alone. */
    group_key: model.text().nullable(),
    /** Refill interval for customers who bought only once. Null: no reminder until a second purchase. */
    default_cycle_days: model.number().nullable(),
    is_active: model.boolean().default(true),
    /** A pharmacist allowed reminders for this flagged item. */
    allow_sensitive: model.boolean().default(false),
    flag: model.enum(RefillItemFlag).nullable(),
    source: model.enum(RefillItemSource).default(RefillItemSource.IMPORT),
    note: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_refill_item_seller_provider_item_unique",
      on: ["seller_id", "provider_id", "item_external_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default RefillItem
