import { model } from "@medusajs/framework/utils"

/**
 * A variant switched off at one branch (stock location), independent of stock
 * and of the store-wide availability record. A row means "not for sale at this
 * branch" until `unavailable_until` passes (null: until switched back on, which
 * deletes the row). Separate from inventory levels, so a POS stock sync never
 * overwrites it.
 */
const VariantLocationAvailability = model
  .define("variant_location_availability", {
    id: model.id({ prefix: "varlocavl" }).primaryKey(),
    variant_id: model.text(),
    stock_location_id: model.text(),
    unavailable_until: model.dateTime().nullable(),
    /** Member who switched it off. */
    changed_by: model.text().nullable(),
  })
  .indexes([
    { on: ["variant_id", "stock_location_id"], unique: true, where: "deleted_at IS NULL" },
    { on: ["stock_location_id"], where: "deleted_at IS NULL" },
  ])

export default VariantLocationAvailability
