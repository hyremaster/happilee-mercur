import { getOrderDetailWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { HttpTypes } from "@mercurjs/types"

import {
  ENRICHMENT_FIELDS,
  enrichVendorOrders,
  loadStoreOrderSettings,
} from "../enrich-vendor-orders"
import { validateSellerOrder } from "../helpers"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.VendorOrderResponse>
) => {
  const sellerId = req.seller_context!.seller_id

  await validateSellerOrder(req.scope, sellerId, req.params.id)

  const workflow = getOrderDetailWorkflow(req.scope)
  const { result } = await workflow.run({
    input: {
      fields: Array.from(new Set([...(req.queryConfig.fields ?? []), ...ENRICHMENT_FIELDS])),
      order_id: req.params.id,
    },
  })

  // Same branch, delivery/pickup, store status and slot as the orders list.
  const [order] = await enrichVendorOrders(
    req.scope,
    [result as { id: string }],
    await loadStoreOrderSettings(req.scope, sellerId)
  )

  res.json({ order: order as unknown as HttpTypes.VendorOrderResponse["order"] })
}
