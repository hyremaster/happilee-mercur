import { model } from "@medusajs/framework/utils"

/**
 * Per-seller search synonym rule persisted in Postgres and pushed to Typesense.
 * When `root` is null, the rule is multi-way (all `terms` match each other).
 * When `root` is set, the rule is one-way (`root` expands to `terms`).
 */
const SearchSynonym = model
  .define("search_synonym", {
    id: model.id({ prefix: "srchsyn" }).primaryKey(),
    seller_id: model.text(),
    synonym_key: model.text(),
    root: model.text().nullable(),
    terms: model.json(),
    is_active: model.boolean().default(true),
  })
  .indexes([
    {
      name: "IDX_search_synonym_seller_key_unique",
      on: ["seller_id", "synonym_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_search_synonym_seller_active",
      on: ["seller_id", "is_active"],
      where: "deleted_at IS NULL",
    },
  ])

export default SearchSynonym
