import { model } from "@medusajs/framework/utils"

/**
 * Per-date override for a stock location's delivery slots (holidays, peak days,
 * custom windows). One active row per `(stock_location_id, date)`.
 *
 * Precedence when evaluating a date:
 * 1. `is_closed = true` → no slots offered on that date.
 * 2. `windows` non-null → replaces that weekday's templates (`{ items: SlotWindowDefinition[] }`).
 * 3. `capacity_override` non-null → replaces `capacity` on that weekday's active templates.
 */
const SlotOverride = model
  .define("SlotOverride", {
    id: model.id({ prefix: "slovr" }).primaryKey(),
    stock_location_id: model.text(),
    date: model.text(),
    is_closed: model.boolean().default(false),
    capacity_override: model.number().nullable(),
    windows: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_slot_override_location_date_unique",
      on: ["stock_location_id", "date"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default SlotOverride
