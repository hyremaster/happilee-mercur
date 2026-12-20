import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, OrderWorkflowEvents } from "@medusajs/framework/utils"
import { StoreOrderStatusType } from "@mercurjs/types"

import { MarketplaceOrderStatusWorkflowEvents } from "../workflows/events"
import {
  notifyStoreMembersWorkflow,
  orderPushContext,
} from "../workflows/member-session/push"

type OrderPlaced = { id: string } | { id: string }[]
type StatusUpdated = { order_id: string; seller_id: string; status: string; changed_by?: string | null }
type BranchMoved = {
  order_id: string
  seller_id: string
  to_location_id: string
  changed_by?: string | null
  reason?: string | null
}

/**
 * Push notifications to the vendor mobile app for orders: new order, order
 * cancelled, order moved to a branch. Sent to store members whose role can see
 * orders and whose branches cover the order (see notifyStoreMembersWorkflow).
 * Never fails the event: a push problem is only logged.
 */
export default async function mobilePushOrdersHandler({
  event,
  container,
}: SubscriberArgs<OrderPlaced | StatusUpdated | BranchMoved>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    if (event.name === OrderWorkflowEvents.PLACED) {
      const orders = Array.isArray(event.data) ? event.data : [event.data as { id: string }]
      for (const { id } of orders) {
        const order = await orderPushContext(container, id)
        if (!order) {
          continue
        }
        await notifyStoreMembersWorkflow(container).run({
          input: {
            seller_id: order.seller_id,
            location_id: order.location_id,
            kind: "new_orders",
            title: `New order ${order.number}`,
            body: [`${order.items} ${order.items === 1 ? "item" : "items"}`, order.total, order.branch]
              .filter(Boolean)
              .join(" · "),
            data: {
              type: "order.placed",
              order_id: order.order_id,
              seller_id: order.seller_id,
              location_id: order.location_id ?? "",
            },
          },
        })
      }
      return
    }

    if (event.name === MarketplaceOrderStatusWorkflowEvents.UPDATED) {
      const data = event.data as StatusUpdated
      if (data.status !== StoreOrderStatusType.CANCELLED) {
        return
      }
      const order = await orderPushContext(container, data.order_id)
      if (!order) {
        return
      }
      await notifyStoreMembersWorkflow(container).run({
        input: {
          seller_id: order.seller_id,
          location_id: order.location_id,
          kind: "order_updates",
          exclude_member_id: data.changed_by ?? null,
          title: `Order ${order.number} cancelled`,
          body: order.branch ? `At ${order.branch}` : "This order won't go out.",
          data: {
            type: "order.cancelled",
            order_id: order.order_id,
            seller_id: order.seller_id,
            location_id: order.location_id ?? "",
          },
        },
      })
      return
    }

    if (event.name === MarketplaceOrderStatusWorkflowEvents.BRANCH_MOVED) {
      const data = event.data as BranchMoved
      const order = await orderPushContext(container, data.order_id)
      if (!order) {
        return
      }
      await notifyStoreMembersWorkflow(container).run({
        input: {
          seller_id: data.seller_id,
          location_id: data.to_location_id,
          kind: "order_updates",
          exclude_member_id: data.changed_by ?? null,
          title: `Order ${order.number} moved to ${order.branch || "your branch"}`,
          body: data.reason ? `Reason: ${data.reason}` : "It's now yours to prepare.",
          data: {
            type: "order.branch_moved",
            order_id: order.order_id,
            seller_id: data.seller_id,
            location_id: data.to_location_id,
          },
        },
      })
    }
  } catch (error) {
    logger.warn(`[push] ${event.name} notification failed: ${(error as Error).message}`)
  }
}

export const config: SubscriberConfig = {
  event: [
    OrderWorkflowEvents.PLACED,
    MarketplaceOrderStatusWorkflowEvents.UPDATED,
    MarketplaceOrderStatusWorkflowEvents.BRANCH_MOVED,
  ],
}
