import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"

import {
  UpsertSlotTemplateStepInput,
  upsertSlotTemplateStep,
} from "../steps/upsert-slot-template"

export type UpsertSlotTemplateWorkflowInput = UpsertSlotTemplateStepInput

export const upsertSlotTemplateWorkflow = createWorkflow(
  "upsert-slot-template",
  (input: WorkflowData<UpsertSlotTemplateWorkflowInput>) => {
    const template = upsertSlotTemplateStep(input)
    return new WorkflowResponse(template)
  }
)
