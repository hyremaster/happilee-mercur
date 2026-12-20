import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import type { HttpTypes } from "@mercurjs/types"

import {
  captureProductRenameSnapshot,
  syncProductRenameTitles,
} from "../../../../workflows/inventory-item/utils/inventory-item-naming"
import { batchUpdateSellerProductsWorkflow } from "../../../../workflows/product"
import type { VendorBatchUpdateProductsType } from "../validators"

// POST /vendor/products/batch: change the status, title or discountable flag of
// several products. Products that miss something they need to go on the store
// stay as they are and come back in `not_ready`.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorBatchUpdateProductsType>,
  res: MedusaResponse<HttpTypes.VendorBatchUpdateProductsResponse>
) => {
  const { update } = req.validatedBody

  const renames = await Promise.all(
    update.flatMap(({ id, title }) =>
      title
        ? [captureProductRenameSnapshot(req.scope, id).then((snapshot) => ({ snapshot, title }))]
        : []
    )
  )

  const { result } = await batchUpdateSellerProductsWorkflow(req.scope).run({
    input: { seller_id: req.seller_context!.seller_id, update },
  })

  for (const { snapshot, title } of renames) {
    if (!snapshot) continue
    try {
      await syncProductRenameTitles(req.scope, snapshot, title)
    } catch {
      // Non-blocking: product update itself succeeded.
    }
  }

  res.json({
    updated: result.updates.map((u) => u.id),
    not_ready: result.not_ready,
  })
}
