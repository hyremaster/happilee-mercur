import { model } from "@medusajs/framework/utils"
import { DeliverySlotType } from "@mercurjs/types"

/**
 * Recurring weekly delivery window template for one stock location (branch).
 *
 * `stock_location_id` is a plain text cross-module reference (no defineLink, no
 * DB FK), matching the `marketplace_profile` and `integration` conventions.
 * Times (`start_time`, `end_time`) are stored as `HH:mm` in the branch's local
 * timezone (IST by default) so weekly schedules stay readable and DST-safe.
 * `weekday` uses JS convention: 0 = Sunday .. 6 = Saturday.
 */
const SlotTemplate = model
  .define("SlotTemplate", {
    id: model.id({ prefix: "sltpl" }).primaryKey(),
    stock_location_id: model.text(),
    weekday: model.number(),
    start_time: model.text(),
    end_time: model.text(),
    cutoff_minutes: model.number().default(0),
    capacity: model.number(),
    type: model.enum(DeliverySlotType).default(DeliverySlotType.STANDARD),
    is_active: model.boolean().default(true),
  })
  .indexes([
    {
      name: "IDX_slot_template_location_weekday_start_unique",
      on: ["stock_location_id", "weekday", "start_time"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_slot_template_location_weekday",
      on: ["stock_location_id", "weekday"],
      where: "deleted_at IS NULL",
    },
  ])

export default SlotTemplate
