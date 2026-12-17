import {
  ContainerRegistrationKeys,
  MedusaError,
  ProductStatus,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { HttpTypes } from "@mercurjs/types"

import { loadVariantPricing } from "../../store-pricing"

type Notice = HttpTypes.VendorBatchProductNotice
type Update = HttpTypes.VendorBatchProductUpdate

export type PlanBatchProductUpdateInput = {
  seller_id: string
  update: Update[]
}

export type BatchProductUpdatePlan = {
  updates: Update[]
  /** Not published, because shoppers would see no price. */
  without_price: Notice[]
  /** Published, but with no picture to show. */
  without_image: Notice[]
}

type ProductRow = {
  id: string
  title: string
  status: string
  thumbnail?: string | null
  images?: { id: string }[] | null
}

/**
 * Checks the products belong to the seller and works out what to change. A
 * product with no price keeps its status; its other changes still apply.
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
    const missing = ids.filter((id) => !owned.has(id))
    if (missing.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Products with ids: ${missing.join(", ")} were not found`
      )
    }

    const { data } = await query.graph({
      entity: "product",
      fields: ["id", "title", "status", "thumbnail", "images.id"],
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

    const priced = new Set<string>()
    if (publishing.length) {
      const { variants } = await loadVariantPricing(container, input.seller_id, {
        product_ids: publishing,
      })
      for (const variant of variants) {
        if ((variant.effective_price ?? 0) > 0) {
          priced.add(variant.product_id)
        }
      }
    }

    const notice = (id: string): Notice => ({
      id,
      title: products.get(id)?.title ?? "",
    })
    const blocked = new Set(publishing.filter((id) => !priced.has(id)))

    const updates = input.update
      .map(({ status, ...rest }): Update =>
        status === undefined || blocked.has(rest.id) ? rest : { ...rest, status }
      )
      .filter((u) => Object.keys(u).length > 1)

    return new StepResponse<BatchProductUpdatePlan>({
      updates,
      without_price: [...blocked].map(notice),
      without_image: publishing
        .filter((id) => {
          const product = products.get(id)
          return !blocked.has(id) && !product?.thumbnail && !product?.images?.length
        })
        .map(notice),
    })
  }
)
