import { model } from "@medusajs/framework/utils"

/**
 * Per-seller merchandising override (curation/pinning rule) persisted in Postgres
 * and synced to Typesense `overrides`.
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
