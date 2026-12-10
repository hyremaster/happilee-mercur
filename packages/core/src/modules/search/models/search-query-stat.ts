import { model } from "@medusajs/framework/utils"

/**
 * Daily per-store search query counts (FR-SRCH-007). One row per store,
 * normalised query and UTC day. Rows belong to one store and are only ever
 * read back for that store.
 */
const SearchQueryStat = model
  .define("search_query_stat", {
    id: model.id({ prefix: "srchqs" }).primaryKey(),
    seller_id: model.text(),
    query: model.text(),
    /** UTC day, `YYYY-MM-DD`. */
    day: model.text(),
    search_count: model.number().default(0),
    nohit_count: model.number().default(0),
    last_searched_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_search_query_stat_seller_query_day_unique",
      on: ["seller_id", "query", "day"],
      unique: true,
    },
    {
      name: "IDX_search_query_stat_seller_day",
      on: ["seller_id", "day"],
    },
  ])

export default SearchQueryStat
