import { model } from "@medusajs/framework/utils"

/**
 * A store's own trending-search choice: a pinned term always shows (in `rank`
 * order, before automatic ones); a hidden term never shows.
 */
const SearchTrendingTerm = model
  .define("search_trending_term", {
    id: model.id({ prefix: "srchtt" }).primaryKey(),
    seller_id: model.text(),
    label: model.text(),
    term_key: model.text(),
    mode: model.enum(["pinned", "hidden"]),
    rank: model.number().default(0),
  })
  .indexes([
    {
      name: "IDX_search_trending_term_seller_key_unique",
      on: ["seller_id", "term_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default SearchTrendingTerm
