import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"

import { planBatchProductUpdateStep, type PlanBatchProductUpdateInput } from "../steps"

/** Publish, draft, rename or change discountable on several of a seller's products. */
export const batchUpdateSellerProductsWorkflow = createWorkflow(
  "batch-update-seller-products",
  function (input: PlanBatchProductUpdateInput) {
    const plan = planBatchProductUpdateStep(input)

    when({ plan }, ({ plan }) => plan.updates.length > 0).then(() => {
      updateProductsWorkflow.runAsStep({
        input: {
          products: transform({ plan }, ({ plan }) => plan.updates),
          additional_data: { seller_id: input.seller_id },
        },
      })
    })

    return new WorkflowResponse(plan)
  }
)
