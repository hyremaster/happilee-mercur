import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { SearchEvents } from "@mercurjs/types"

import {
  setVariantsAvailabilityStep,
  SetVariantsAvailabilityStepInput,
} from "../steps/set-variants-availability"

export const setVariantsAvailabilityWorkflowId = "set-variants-availability"

/** Mark many variants (e.g. a whole product) available or unavailable in one go. */
export const setVariantsAvailabilityWorkflow = createWorkflow(
  setVariantsAvailabilityWorkflowId,
  function (input: SetVariantsAvailabilityStepInput) {
    const result = setVariantsAvailabilityStep(input)
    // Search counts unavailable variants as out of stock at every branch.
    emitEventStep({
      eventName: SearchEvents.BRANCH_STOCK_CHANGED,
      data: transform({ input }, ({ input }) => ({ ids: [], variant_ids: input.variant_ids })),
    })
    return new WorkflowResponse(result)
  }
)
