import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { IInventoryService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { updateReservationsWorkflow } from "@medusajs/medusa/core-flows"
import { MercurModules } from "@mercurjs/types"

import {
  buildSlotKey,
  buildWithin12hSlotKey,
  DeliverySlotModuleService,
  parseSlotKey,
} from "../../../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { computeOrderBranchOptions } from "../../../../../workflows/marketplace-profile/utils/order-branch-options"
import { resolveOrderStoreStatusContext } from "../../../../../workflows/marketplace-profile"
import { MarketplaceOrderStatusWorkflowEvents } from "../../../../../workflows/events"
import { validateSellerStockLocation } from "../../../stock-locations/helpers"
import { validateSellerOrder } from "../../helpers"
import { VendorMoveOrderBranchType } from "../../validators"

/**
 * POST /vendor/orders/:id/move-branch
 *
 * Moves an order that hasn't been fulfilled to another branch: its held stock,
 * its delivery slot booking (same time, if the branch has room) and the branch
 * it's packed at. Recorded in the order's history with the reason.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorMoveOrderBranchType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const orderId = req.params.id
  const { location_id: targetId, reason, allow_short } = req.validatedBody

  await validateSellerOrder(req.scope, sellerId, orderId)
  await validateSellerStockLocation(req.scope, sellerId, targetId)

  const status = await resolveOrderStoreStatusContext(req.scope, sellerId, orderId)
  if (status.current === "delivered" || status.current === "cancelled") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order is finished, so it can't change branch.")
  }

  const plan = await computeOrderBranchOptions(req.scope, sellerId, orderId)
  if (plan.has_fulfillment) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This order is already fulfilled at its branch. Cancel the fulfilment before moving it."
    )
  }
  const from = plan.options.find((o) => o.current)
  const target = plan.options.find((o) => o.id === targetId)
  if (!target || target.current) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose a different branch.")
  }
  if (target.skipped === "inactive" || target.skipped === "online_off") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `${target.name} doesn't take online orders.`)
  }
  if (target.covers_address === false) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `${target.name} doesn't deliver to this address.`)
  }
  if (!target.all_in_stock && !allow_short) {
    const short = target.lines.filter((l) => l.available < l.needed).map((l) => l.title)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `${target.name} doesn't have enough of: ${short.join(", ")}.`)
  }
  if (target.slot && !target.slot.has_room) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `${target.name} has no room in this order's delivery slot.`)
  }

  // Held stock moves with the order.
  const inventory = req.scope.resolve<IInventoryService>(Modules.INVENTORY)
  const lineIds = target.lines.map((l) => l.line_item_id)
  const reservations = lineIds.length
    ? await inventory.listReservationItems({ line_item_id: lineIds }, { take: null })
    : []
  const moving = reservations.filter((r) => r.location_id !== targetId)
  if (moving.length) {
    await updateReservationsWorkflow(req.scope).run({
      input: { updates: moving.map((r) => ({ id: r.id, location_id: targetId })) },
    })
  }

  // So does the delivery slot booking, at the same time.
  try {
    const slots = req.scope.resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)
    const [booking] = await slots.listSlotBookings({ order_id: orderId })
    if (booking) {
      const parsed = parseSlotKey(booking.slot_key)
      const slot_key = parsed.is_within_12h
        ? buildWithin12hSlotKey(targetId, parsed.date)
        : buildSlotKey(targetId, parsed.date, parsed.start_time)
      await slots.updateSlotBookings({ id: booking.id, slot_key, stock_location_id: targetId })
    }
  } catch (e) {
    if (e instanceof MedusaError) throw e
    // Delivery slots are optional.
  }

  const profile = req.scope.resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
  const [extension] = await profile.listOrderExtensions({ order_id: orderId })
  if (extension) {
    await profile.updateOrderExtensions({ id: extension.id, fulfilment_location_id: targetId })
  } else {
    await profile.createOrderExtensions({
      order_id: orderId,
      seller_id: sellerId,
      current_status: status.current,
      fulfilment_location_id: targetId,
    })
  }
  await profile.createStoreOrderStatusEvents([
    {
      order_id: orderId,
      seller_id: sellerId,
      status: status.current,
      changed_by: req.auth_context.actor_id,
      note: `Moved from ${from?.name ?? "its branch"} to ${target.name}${reason ? `: ${reason}` : ""}`,
      metadata: { kind: "branch_move", from_location_id: from?.id ?? null, to_location_id: targetId },
    },
  ])

  await req.scope.resolve(Modules.EVENT_BUS).emit({
    name: MarketplaceOrderStatusWorkflowEvents.BRANCH_MOVED,
    data: {
      order_id: orderId,
      seller_id: sellerId,
      from_location_id: from?.id ?? null,
      to_location_id: targetId,
      changed_by: req.auth_context.actor_id,
      reason: reason ?? null,
    },
  })

  res.json({ location_id: targetId, location_name: target.name })
}
