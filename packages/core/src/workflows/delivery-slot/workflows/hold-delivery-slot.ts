import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
  transform,
} from "@medusajs/framework/workflows-sdk"
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows"

import { slotLockKey } from "../../../modules/delivery-slot"
import {
  HoldDeliverySlotStepInput,
  holdDeliverySlotStep,
} from "../steps/hold-delivery-slot"

export const SLOT_LOCK_TIMEOUT_SECONDS = 5
export const SLOT_LOCK_RETRY_INTERVAL_SECONDS = 0.05
export const SLOT_LOCK_TTL_SECONDS = 15

export type HoldDeliverySlotWorkflowInput = HoldDeliverySlotStepInput

/**
 * Reserves one order of capacity on a delivery slot for a cart (D-027,
 * FR-SLOT-002/004). Serialized per `slot:<slot_key>` via `acquireLockStep` so
 * parallel requests for the last remaining capacity cannot oversell.
 */
export const holdDeliverySlotWorkflow = createWorkflow(
  "hold-delivery-slot",
  (input: WorkflowData<HoldDeliverySlotWorkflowInput>) => {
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

    const hold = holdDeliverySlotStep(input)

    releaseLockStep({
      key: lockKey,
      executeOnSubWorkflow: true,
    })

    return new WorkflowResponse(hold)
  }
)
