import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  setVariantsAvailabilityStep,
  SetVariantsAvailabilityStepInput,
} from "../steps/set-variants-availability"

export const setVariantsAvailabilityWorkflowId = "set-variants-availability"

/** Mark many variants (e.g. a whole product) available or unavailable in one go. */
export const setVariantsAvailabilityWorkflow = createWorkflow(
  setVariantsAvailabilityWorkflowId,
  function (input: SetVariantsAvailabilityStepInput) {
    return new WorkflowResponse(setVariantsAvailabilityStep(input))
  }
)
