import { model } from "@medusajs/framework/utils"

/**
 * One shopper picking a product found by search, folded to one row per store,
 * shopper, term and UTC day. Feeds the store's trending searches. The shopper
 * is an anonymous browser id, stored only as a hash; there is no customer
 * link. Rows are pruned after TREND_SIGNAL_RETENTION_DAYS.
 */
const SearchTrendSignal = model
  .define("search_trend_signal", {
    id: model.id({ prefix: "srchts" }).primaryKey(),
    seller_id: model.text(),
    session_hash: model.text(),
    /** Folded label (see trendingTermKey). */
    term_key: model.text(),
    /** The product's own words the search matched, e.g. "Eberclin". */
    label: model.text(),
    /** UTC day, `YYYY-MM-DD`. */
    day: model.text(),
    /** `add_to_cart` once any pick that day added to cart, else `click`. */
    action: model.text().default("click"),
    /** Last product picked for this term (for debugging and vendor preview). */
    product_id: model.text(),
    /** True when the term or product touches a sensitive topic. */
    is_sensitive: model.boolean().default(false),
  })
  .indexes([
    {
      name: "IDX_search_trend_signal_unique",
      on: ["seller_id", "session_hash", "term_key", "day"],
      unique: true,
    },
    {
      name: "IDX_search_trend_signal_seller_day",
      on: ["seller_id", "day"],
    },
  ])

export default SearchTrendSignal
