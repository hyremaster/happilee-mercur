import { model } from "@medusajs/framework/utils"

/**
 * Per-seller merchandising rule (pin/hide products for a query). Applied per
 * request with Typesense `pinned_hits`/`hidden_hits` scoped to the store, never
 * stored collection-wide, so it can't affect another store's results.
 */
const SearchOverride = model
  .define("search_override", {
    id: model.id({ prefix: "srchovr" }).primaryKey(),
    seller_id: model.text(),
    name: model.text(),
    query: model.text(),
    match_type: model.text().default("exact"),
    pinned_product_ids: model.json(),
    hidden_product_ids: model.json(),
    /** Deprecated: no longer accepted or applied (raw filters were a cross-store risk). */
    filter_by: model.text().nullable(),
    is_active: model.boolean().default(true),
  })
  .indexes([
    {
      name: "IDX_search_override_seller_name_unique",
      on: ["seller_id", "name"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_search_override_seller_active",
      on: ["seller_id", "is_active"],
      where: "deleted_at IS NULL",
    },
  ])

export default SearchOverride
