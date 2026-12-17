import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { createOrderFulfillmentWorkflow } from "@medusajs/medusa/core-flows"
import { StoreOrderStatusType } from "@mercurjs/types"

import { repairReservedInventory } from "../../../../../utils/repair-reserved-inventory"
import {
  resolveOrderStoreStatusContext,
  updateOrderStoreStatusWorkflow,
} from "../../../../../workflows/marketplace-profile"
import {
  loadOrderForBranch,
  remainingLines,
  resolveOrderBranchId,
} from "../../../../../workflows/marketplace-profile/utils/order-branch"
import { resolveStoreStockMode } from "../../../../../workflows/marketplace-profile/utils/store-stock-mode"
import { validateSellerOrder } from "../../helpers"
import { VendorUpdateOrderStoreStatusType } from "../../validators"

const PACKED_STATUSES: string[] = [
  StoreOrderStatusType.READY_FOR_PICKUP,
  StoreOrderStatusType.OUT_FOR_DELIVERY,
]

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params
  const sellerId = req.seller_context!.seller_id

  await validateSellerOrder(req.scope, sellerId, id)

  const [context, stock_mode] = await Promise.all([
    resolveOrderStoreStatusContext(req.scope, sellerId, id),
    resolveStoreStockMode(req.scope, sellerId),
  ])

  res.json({
    current: context.current,
    allowed_next: context.allowed_next,
    statuses: context.statuses,
    history: context.history,
    fulfillment_type: context.fulfillment_type,
    stock_mode,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateOrderStoreStatusType>,
  res: MedusaResponse
) => {
  const { id } = req.params
  const sellerId = req.seller_context!.seller_id
  const memberId = req.auth_context.actor_id
  const target = req.validatedBody.status

  await validateSellerOrder(req.scope, sellerId, id)

  // Packing an order of a store that manages its own stock fulfils whatever is
  // left from the order's branch, which takes the stock off. Stores whose POS
  // owns stock (GoFrugal) are fulfilled from the POS bill instead.
  if (PACKED_STATUSES.includes(target)) {
    const before = await resolveOrderStoreStatusContext(req.scope, sellerId, id)
    const allowed = before.allowed_next.includes(target)
    if (allowed && (await resolveStoreStockMode(req.scope, sellerId)) === "manual") {
      const loaded = await loadOrderForBranch(req.scope, id)
      const left = loaded ? remainingLines(loaded.lines) : []
      const locationId = left.length
        ? await resolveOrderBranchId(req.scope, id, loaded?.order)
        : null
      if (left.length && locationId) {
        const { errors } = await createOrderFulfillmentWorkflow(req.scope).run({
          input: {
            order_id: id,
            created_by: sellerId,
            location_id: locationId,
            items: left.map((l) => ({ id: l.id, quantity: l.remaining })),
          },
          throwOnError: false,
        })
        if (errors.length) {
          await repairReservedInventory(req.scope)
          throw errors[0].error
        }
      }
    }
  }

  await updateOrderStoreStatusWorkflow(req.scope).run({
    input: {
      order_id: id,
      seller_id: sellerId,
      status: target,
      changed_by: memberId,
      note: req.validatedBody.note ?? null,
    },
  })

  const context = await resolveOrderStoreStatusContext(req.scope, sellerId, id)

  res.json({
    current: context.current,
    allowed_next: context.allowed_next,
    statuses: context.statuses,
    history: context.history,
    fulfillment_type: context.fulfillment_type,
  })
}
