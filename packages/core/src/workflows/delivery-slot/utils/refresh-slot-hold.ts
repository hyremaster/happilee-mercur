import { MedusaContainer } from "@medusajs/framework/types"
import { DeliverySlotPromiseType, MercurModules } from "@mercurjs/types"

import {
  DEFAULT_SLOT_HOLD_TTL_MINUTES,
  DeliverySlotModuleService,
} from "../../../modules/delivery-slot"

/**
 * Refreshes an active delivery-slot hold's TTL when payment is initiated so
 * the hold doesn't expire mid-gateway (P06 §3, D-027). Expired holds are left
 * untouched so completion enforces capacity re-validation.
 */
export async function refreshActiveSlotHold(
  container: MedusaContainer,
  cartId: string
): Promise<void> {
  const slotService = container.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const hold = await slotService.getHoldByCartId(cartId)
  if (!hold) {
    return
  }
  const now = new Date()
  if (new Date(hold.expires_at).getTime() <= now.getTime()) {
    return
  }
  const refreshedExpiry = new Date(
    now.getTime() + DEFAULT_SLOT_HOLD_TTL_MINUTES * 60 * 1000
  )
  await slotService.updateSlotHolds({
    id: hold.id,
    expires_at: refreshedExpiry,
    promise_type: hold.promise_type as DeliverySlotPromiseType,
  })
}
