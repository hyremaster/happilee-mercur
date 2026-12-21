import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { SearchEvents } from "@mercurjs/types"

import {
  setVariantAvailabilityStep,
  SetVariantAvailabilityStepInput,
} from "../steps/set-variant-availability"

export const setVariantAvailabilityWorkflowId = "set-variant-availability"

export const setVariantAvailabilityWorkflow = createWorkflow(
  setVariantAvailabilityWorkflowId,
  function (input: SetVariantAvailabilityStepInput) {
    const availability = setVariantAvailabilityStep(input)
    // Search counts unavailable variants as out of stock at every branch.
    emitEventStep({
      eventName: SearchEvents.BRANCH_STOCK_CHANGED,
      data: transform({ input }, ({ input }) => ({ ids: [], variant_ids: [input.variant_id] })),
    })

    return new WorkflowResponse(availability)
  }
)
