import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
  transform,
} from "@medusajs/framework/workflows-sdk"
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows"

import { slotLockKey } from "../../../modules/delivery-slot"
import {
  BookDeliverySlotStepInput,
  bookDeliverySlotStep,
} from "../steps/book-delivery-slot"
import {
  SLOT_LOCK_RETRY_INTERVAL_SECONDS,
  SLOT_LOCK_TIMEOUT_SECONDS,
  SLOT_LOCK_TTL_SECONDS,
} from "./hold-delivery-slot"

export type BookDeliverySlotWorkflowInput = BookDeliverySlotStepInput

/**
 * Books a delivery slot for an order, consuming the cart's hold if present
 * (D-027, FR-CHK-009). Uses `executeOnSubWorkflow: true` on locking steps so
 * it still serializes per `slot:<slot_key>` when run inside cart completion.
 */
export const bookDeliverySlotWorkflow = createWorkflow(
  "book-delivery-slot",
  (input: WorkflowData<BookDeliverySlotWorkflowInput>) => {
    const lockKey = transform({ input }, (data) =>
      slotLockKey(data.input.slot_key)
    )

    acquireLockStep({
      key: lockKey,
      timeout: SLOT_LOCK_TIMEOUT_SECONDS,
      retryInterval: SLOT_LOCK_RETRY_INTERVAL_SECONDS,
      ttl: SLOT_LOCK_TTL_SECONDS,
      executeOnSubWorkflow: true,
    })

    const booking = bookDeliverySlotStep(input)

    releaseLockStep({
      key: lockKey,
      executeOnSubWorkflow: true,
    })

    return new WorkflowResponse(booking)
  }
)
