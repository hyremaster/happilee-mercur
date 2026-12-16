import { model } from "@medusajs/framework/utils"

/**
 * What the store's pricing screens know about one of its Medusa price lists,
 * which has no metadata of its own.
 *
 * - `offer`: the store's one hidden list of everyday selling prices, written
 *   from the product page. Never shown or edited as a price list.
 * - `sale`: a timed sale made in Sales & offers, with the rule it was made
 *   with and each variant's MRP at the time, so it can be edited and its
 *   prices explained later.
 */
const ManagedPriceList = model
  .define("managed_price_list", {
    id: model.id({ prefix: "mpl" }).primaryKey(),
    seller_id: model.text(),
    price_list_id: model.text(),
    kind: model.enum(["offer", "sale"]),
    /** Sale only: how each price is worked out from the MRP. */
    discount_type: model.enum(["percent", "amount_off", "fixed_price"]).nullable(),
    discount_value: model.float().nullable(),
    round_down: model.boolean().default(true),
    include_unchanged: model.boolean().default(false),
    /** Sale only: the products chosen, including ones that got no price. */
    product_ids: model.json().nullable(),
    /** Sale only: `{ [variant_id]: mrp }` when the prices were saved. */
    mrp_snapshot: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_managed_price_list_price_list_unique",
      on: ["price_list_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_managed_price_list_seller_kind",
      on: ["seller_id", "kind"],
      where: "deleted_at IS NULL",
    },
  ])

export default ManagedPriceList
