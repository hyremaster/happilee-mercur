import { model } from "@medusajs/framework/utils"

/**
 * Per-seller search synonym rule. Applied at index time: matching products of
 * this store get the group's terms in `synonym_terms`, so the rule never
 * changes another store's results.
 * When `root` is null, the rule is multi-way (all `terms` match each other).
 * When `root` is set, the rule is one-way (searching `root` also finds `terms`).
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
