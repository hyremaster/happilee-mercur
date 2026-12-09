import { model } from "@medusajs/framework/utils"
import { RefillPreferenceStatus } from "@mercurjs/types"

/** A phone's reminder consent for a store (D-055: opt-out model for now). */
const CustomerReminderPreference = model
  .define("CustomerReminderPreference", {
    id: model.id({ prefix: "rrpref" }).primaryKey(),
    seller_id: model.text(),
    phone_e164: model.text(),
    status: model.enum(RefillPreferenceStatus).default(RefillPreferenceStatus.UNKNOWN),
    source: model.text().nullable(),
    opted_in_at: model.dateTime().nullable(),
    opted_out_at: model.dateTime().nullable(),
    snoozed_until: model.text().nullable(),
    is_unreachable: model.boolean().default(false),
  })
  .indexes([
    {
      name: "IDX_customer_reminder_preference_unique",
      on: ["seller_id", "phone_e164"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default CustomerReminderPreference
