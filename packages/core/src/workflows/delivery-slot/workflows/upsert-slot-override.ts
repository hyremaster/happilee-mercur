import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"

import {
  UpsertSlotOverrideStepInput,
  upsertSlotOverrideStep,
} from "../steps/upsert-slot-override"

export type UpsertSlotOverrideWorkflowInput = UpsertSlotOverrideStepInput

export const upsertSlotOverrideWorkflow = createWorkflow(
  "upsert-slot-override",
  (input: WorkflowData<UpsertSlotOverrideWorkflowInput>) => {
    const override = upsertSlotOverrideStep(input)
    return new WorkflowResponse(override)
  }
)
