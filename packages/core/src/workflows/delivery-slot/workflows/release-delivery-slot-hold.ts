import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"

import {
  ReleaseDeliverySlotHoldStepInput,
  releaseDeliverySlotHoldStep,
} from "../steps/release-delivery-slot-hold"

export type ReleaseDeliverySlotHoldWorkflowInput =
  ReleaseDeliverySlotHoldStepInput

/** Releases either one cart's hold or all expired holds. */
export const releaseDeliverySlotHoldWorkflow = createWorkflow(
  "release-delivery-slot-hold",
  (input: WorkflowData<ReleaseDeliverySlotHoldWorkflowInput>) => {
    const result = releaseDeliverySlotHoldStep(input)
    return new WorkflowResponse(result)
  }
)
