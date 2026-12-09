import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"

import {
  UpsertDeliveryChargeRuleStepInput,
  upsertDeliveryChargeRuleStep,
} from "../steps/upsert-delivery-charge-rule"

export type UpsertDeliveryChargeRuleWorkflowInput =
  UpsertDeliveryChargeRuleStepInput

export const upsertDeliveryChargeRuleWorkflow = createWorkflow(
  "upsert-delivery-charge-rule",
  (input: WorkflowData<UpsertDeliveryChargeRuleWorkflowInput>) => {
    const rule = upsertDeliveryChargeRuleStep(input)
    return new WorkflowResponse(rule)
  }
)
