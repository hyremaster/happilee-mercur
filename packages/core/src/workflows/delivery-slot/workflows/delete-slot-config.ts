import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"

import {
  DeleteSlotOverrideStepInput,
  DeleteSlotTemplateStepInput,
  deleteSlotOverrideStep,
  deleteSlotTemplateStep,
} from "../steps/delete-slot-config"

export const deleteSlotTemplateWorkflow = createWorkflow(
  "delete-slot-template",
  (input: WorkflowData<DeleteSlotTemplateStepInput>) => {
    const res = deleteSlotTemplateStep(input)
    return new WorkflowResponse(res)
  }
)

export const deleteSlotOverrideWorkflow = createWorkflow(
  "delete-slot-override",
  (input: WorkflowData<DeleteSlotOverrideStepInput>) => {
    const res = deleteSlotOverrideStep(input)
    return new WorkflowResponse(res)
  }
)
