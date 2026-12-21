import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { SearchEvents } from "@mercurjs/types"

import {
  setVariantBranchAvailabilityStep,
  SetVariantBranchAvailabilityStepInput,
} from "../steps/set-variant-branch-availability"

export const setVariantBranchAvailabilityWorkflowId = "set-variant-branch-availability"

/**
 * Switch variants off or on at some branches, then refresh their search
 * stock (a product off at a branch isn't "in stock" there).
 */
export const setVariantBranchAvailabilityWorkflow = createWorkflow(
  setVariantBranchAvailabilityWorkflowId,
  function (input: SetVariantBranchAvailabilityStepInput & { product_ids: string[] }) {
    const result = setVariantBranchAvailabilityStep(input)
    emitEventStep({
      eventName: SearchEvents.BRANCH_STOCK_CHANGED,
      data: transform({ input }, ({ input }) => ({ ids: input.product_ids, variant_ids: input.variant_ids })),
    })
    return new WorkflowResponse(result)
  }
)
