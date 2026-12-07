import { model } from "@medusajs/framework/utils"
import { RefillScheduleConfidence, RefillScheduleStatus } from "@mercurjs/types"

/**
 * When a customer's next refill of one chronic medicine is due (plan §6.3).
 * Derived fields are recomputed on every run from walk-in sales; `status`,
 * `unanswered` and `snoozed_until` are kept between runs.
 */
const RefillSchedule = model
  .define("RefillSchedule", {
    id: model.id({ prefix: "rrsch" }).primaryKey(),
    seller_id: model.text(),
    phone_e164: model.text(),
    /** The phone, or the customer code when one phone buys for several customers. */
    patient_key: model.text(),
    group_key: model.text(),
    item_external_ids: model.json(),
    last_location_external_id: model.text().nullable(),
    last_purchased_on: model.text(),
    last_quantity: model.float(),
    events: model.number(),
    cycle_days: model.number(),
    confidence: model.enum(RefillScheduleConfidence),
    next_due_on: model.text(),
    unanswered: model.number().default(0),
    status: model.enum(RefillScheduleStatus).default(RefillScheduleStatus.ACTIVE),
    paused_reason: model.text().nullable(),
    snoozed_until: model.text().nullable(),
    last_skip_reason: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_refill_schedule_unique",
      on: ["seller_id", "phone_e164", "patient_key", "group_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_refill_schedule_due",
      on: ["seller_id", "next_due_on"],
      where: "deleted_at IS NULL",
    },
  ])

export default RefillSchedule
