import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, ProductStatus } from "@medusajs/framework/utils"
import type { VendorProductBatchResponse } from "@mercurjs/types"

import { assignProductsToBrandWorkflow } from "../../../workflows/brand"
import { loadProductSummaries } from "../../../workflows/product-overview"
import type { VendorProductBatchType } from "../product-overview/validators"

// POST /vendor/product-batch: put products on or off the store, or set their
// category or brand. Publishing skips products that miss something they need.
export const POST = async (req: AuthenticatedMedusaRequest<VendorProductBatchType>, res: MedusaResponse<VendorProductBatchResponse>) => {
  const sellerId = req.seller_context!.seller_id
  const body = req.validatedBody
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: links } = await query.graph({ entity: "product_seller", fields: ["product_id"], filters: { seller_id: sellerId, product_id: body.product_ids } })
  const own = new Set((links as { product_id: string }[]).map((l) => l.product_id))
  const foreign = body.product_ids.filter((id) => !own.has(id))
  if (foreign.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Products not found: ${foreign.join(", ")}`)
  const ids = [...new Set(body.product_ids)]

  if (body.action === "publish") {
    const rows = await loadProductSummaries(req.scope, sellerId, ids)
    const ready = rows.filter((r) => r.can_go_live).map((r) => r.id)
    const skipped = rows.filter((r) => !r.can_go_live).map((r) => ({ id: r.id, missing: r.missing_required }))
    if (ready.length) {
      await updateProductsWorkflow(req.scope).run({ input: { selector: { id: ready }, update: { status: ProductStatus.PUBLISHED } } })
    }
    return res.json({ updated: ready, skipped })
  }
  if (body.action === "unpublish") {
    await updateProductsWorkflow(req.scope).run({ input: { selector: { id: ids }, update: { status: ProductStatus.DRAFT } } })
    return res.json({ updated: ids, skipped: [] })
  }
  if (body.action === "set_category") {
    const { data } = await query.graph({ entity: "product_category", fields: ["id"], filters: { id: body.category_id! } })
    if (!data.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Category ${body.category_id} was not found`)
    await updateProductsWorkflow(req.scope).run({ input: { products: ids.map((id) => ({ id, category_ids: [body.category_id!] })) } })
    return res.json({ updated: ids, skipped: [] })
  }
  await assignProductsToBrandWorkflow(req.scope).run({ input: { seller_id: sellerId, brand_id: body.brand_id!, add: ids, remove: [] } })
  res.json({ updated: ids, skipped: [] })
}
