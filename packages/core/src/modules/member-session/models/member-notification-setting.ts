import { model } from "@medusajs/framework/utils"

/**
 * A member's push notification choices for one store. No row = defaults
 * (everything on, no quiet hours).
 */
const MemberNotificationSetting = model
  .define("MemberNotificationSetting", {
    id: model.id({ prefix: "mnset" }).primaryKey(),
    member_id: model.text(),
    seller_id: model.text(),
    new_orders: model.boolean().default(true),
    order_updates: model.boolean().default(true),
    /** "HH:MM" in `timezone`; pushes arrive without sound in this window. */
    quiet_hours_start: model.text().nullable(),
    quiet_hours_end: model.text().nullable(),
    timezone: model.text().default("Asia/Kolkata"),
  })
  .indexes([
    { on: ["member_id", "seller_id"], unique: true, where: "deleted_at IS NULL" },
    { on: ["seller_id"], where: "deleted_at IS NULL" },
  ])

export default MemberNotificationSetting
