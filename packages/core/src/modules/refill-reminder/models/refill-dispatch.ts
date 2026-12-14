import { model } from "@medusajs/framework/utils"
import { RefillDispatchStatus } from "@mercurjs/types"

/**
 * One reminder to one phone, covering every refill due around the same time
 * (plan §6.4). `items` names the medicines for staff only: the message itself
 * never names a medicine (D-057). Dry-run rows are computed but never sent.
 */
const RefillDispatch = model
  .define("RefillDispatch", {
    id: model.id({ prefix: "rrdsp" }).primaryKey(),
    seller_id: model.text(),
    phone_e164: model.text(),
    greeting_name: model.text(),
    location_external_id: model.text().nullable(),
    schedule_ids: model.json(),
    /** Staff-only detail per medicine, with the purchase it was computed from. */
    items: model.json(),
    due_on: model.text(),
    status: model.enum(RefillDispatchStatus),
    cancel_reason: model.text().nullable(),
    provider_id: model.text().nullable(),
    provider_message_id: model.text().nullable(),
    /** Set when the reminder went out in a provider broadcast (no per-message id then). */
    provider_broadcast_id: model.text().nullable(),
    /**
     * The idempotency key of the broadcast this reminder is in. Kept while the
     * outcome is unknown, so a retry reuses it and can't send twice.
     */
    broadcast_key: model.text().nullable(),
    attempts: model.number().default(0),
    next_attempt_at: model.dateTime().nullable(),
    last_error: model.text().nullable(),
    sent_at: model.dateTime().nullable(),
    /** When the delivery status was last read from the messaging provider. */
    status_checked_at: model.dateTime().nullable(),
    reply: model.text().nullable(),
    replied_at: model.dateTime().nullable(),
    staff_status: model.text().nullable(),
    staff_note: model.text().nullable(),
    converted_at: model.dateTime().nullable(),
  })
  .indexes([
    {
      name: "IDX_refill_dispatch_open_unique",
      on: ["seller_id", "phone_e164"],
      unique: true,
      where: "deleted_at IS NULL AND status IN ('dry_run', 'review', 'pending', 'sending')",
    },
    {
      name: "IDX_refill_dispatch_seller_status",
      on: ["seller_id", "status"],
      where: "deleted_at IS NULL",
    },
  ])

export default RefillDispatch
