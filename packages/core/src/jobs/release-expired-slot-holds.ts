import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { releaseDeliverySlotHoldWorkflow } from "../workflows/delivery-slot"

/**
 * Deletes expired delivery-slot holds every minute (P06 §3, D-027).
 * Capacity math already ignores holds past `expires_at`, so this keeps the
 * `slot_hold` table small and frees `cart_id` rows cleanly.
 */
export default async function releaseExpiredSlotHoldsJob(
  container: MedusaContainer
) {
  const { result } = await releaseDeliverySlotHoldWorkflow(container).run({
    input: { expired_before: new Date().toISOString() },
  })

  if (result.released > 0) {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .info(`release-expired-slot-holds: purged ${result.released} expired hold(s).`)
  }
}

export const config = {
  name: "release-expired-slot-holds",
  schedule: "* * * * *",
}
