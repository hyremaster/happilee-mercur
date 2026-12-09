import { model } from "@medusajs/framework/utils"
import {
  DeliverySlotBookingStatus,
  DeliverySlotPromiseType,
} from "@mercurjs/types"

/**
 * Confirmed slot booking attached to an order (D-027, FR-CHK-009). One booking
 * per order (`order_id` unique). Only `status = 'booked'` rows consume slot
 * capacity; cancellations set `status = 'released'` so capacity returns
 * immediately while keeping order history intact.
 */
const SlotBooking = model
  .define("SlotBooking", {
    id: model.id({ prefix: "slbkg" }).primaryKey(),
    slot_key: model.text(),
    order_id: model.text(),
    stock_location_id: model.text(),
    starts_at: model.dateTime(),
    ends_at: model.dateTime(),
    promise_type: model
      .enum(DeliverySlotPromiseType)
      .default(DeliverySlotPromiseType.SLOT),
    status: model
      .enum(DeliverySlotBookingStatus)
      .default(DeliverySlotBookingStatus.BOOKED),
  })
  .indexes([
    {
      name: "IDX_slot_booking_order_id_unique",
      on: ["order_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_slot_booking_slot_key_status",
      on: ["slot_key", "status"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_slot_booking_location_starts",
      on: ["stock_location_id", "starts_at"],
      where: "deleted_at IS NULL",
    },
  ])

export default SlotBooking
