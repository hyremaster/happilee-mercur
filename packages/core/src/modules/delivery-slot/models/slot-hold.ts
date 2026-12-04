import { model } from "@medusajs/framework/utils"
import { DeliverySlotPromiseType } from "@mercurjs/types"

/**
 * Temporary capacity reservation while a customer completes checkout (D-027,
 * FR-SLOT-004). One active hold per cart (`cart_id` unique); picking a new slot
 * replaces the previous hold. Holds past `expires_at` no longer count toward
 * used capacity even before the cleanup job removes them.
 */
const SlotHold = model
  .define("SlotHold", {
    id: model.id({ prefix: "slhld" }).primaryKey(),
    slot_key: model.text(),
    stock_location_id: model.text(),
    cart_id: model.text(),
    starts_at: model.dateTime().nullable(),
    ends_at: model.dateTime().nullable(),
    promise_type: model
      .enum(DeliverySlotPromiseType)
      .default(DeliverySlotPromiseType.SLOT),
    expires_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_slot_hold_cart_id_unique",
      on: ["cart_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_slot_hold_slot_key_expires",
      on: ["slot_key", "expires_at"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_slot_hold_expires_at",
      on: ["expires_at"],
      where: "deleted_at IS NULL",
    },
  ])

export default SlotHold
