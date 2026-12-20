import {
  ContainerRegistrationKeys,
  MedusaError,
  ProductStatus,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { HttpTypes } from "@mercurjs/types"

import { loadProductSummaries } from "../../product-overview"

type Notice = HttpTypes.VendorBatchProductNotice
type Update = HttpTypes.VendorBatchProductUpdate

export type PlanBatchProductUpdateInput = {
  seller_id: string
  update: Update[]
}

export type BatchProductUpdatePlan = {
  updates: Update[]
  /** Not published: each still misses something it needs to go on the store. */
  not_ready: Notice[]
}

type ProductRow = {
  id: string
  title: string
  status: string
}

/**
 * Checks the products belong to the seller and works out what to change. A
 * product publishes only when it passes the same readiness checks as the
 * products workspace (photo, category, price, required details); otherwise it
 * keeps its status and its other changes still apply.
 */
export const planBatchProductUpdateStep = createStep(
  "plan-batch-product-update",
  async (input: PlanBatchProductUpdateInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const ids = input.update.map((u) => u.id)

    const { data: links } = await query.graph({
      entity: "product_seller",
      fields: ["product_id"],
      filters: { seller_id: input.seller_id, product_id: ids },
    })
    const owned = new Set(links.map((l) => l.product_id))
    const foreign = ids.filter((id) => !owned.has(id))
    if (foreign.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Products with ids: ${foreign.join(", ")} were not found`
      )
    }

    const { data } = await query.graph({
      entity: "product",
      fields: ["id", "title", "status"],
      filters: { id: ids },
    })
    const products = new Map((data as ProductRow[]).map((p) => [p.id, p]))

    const publishing = input.update
      .filter(
        (u) =>
          u.status === ProductStatus.PUBLISHED &&
          products.get(u.id)?.status !== ProductStatus.PUBLISHED
      )
      .map((u) => u.id)

    // Same readiness checks as the products workspace.
    const summaries = new Map(
      (await loadProductSummaries(container, input.seller_id, publishing)).map(
        (summary) => [summary.id, summary]
      )
    )
    const blocked = new Set(
      publishing.filter((id) => !summaries.get(id)?.can_go_live)
    )

    const updates = input.update
      .map(({ status, ...rest }): Update =>
        status === undefined || blocked.has(rest.id) ? rest : { ...rest, status }
      )
      .filter((u) => Object.keys(u).length > 1)

    return new StepResponse<BatchProductUpdatePlan>({
      updates,
      not_ready: [...blocked].map((id) => ({
        id,
        title: products.get(id)?.title ?? "",
        missing: summaries.get(id)?.missing_required ?? [],
      })),
    })
  }
)
