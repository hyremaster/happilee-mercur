import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, RefillDispatchStatus } from "@mercurjs/types"

import type RefillReminderModuleService from "../../../../../../modules/refill-reminder/service"
import {
  locationNamesOf,
  OPEN_DISPATCH_STATUSES,
  retrieveRefillConfig,
  toReviewDispatch,
} from "../../../../../../workflows/refill-reminder"

// POST /vendor/refill-reminders/dispatches/:id/cancel: drop a reminder that
// hasn't been sent.
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const service = req.scope.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const [dispatch] = await service.listRefillDispatches({ id: req.params.id, seller_id: sellerId }, { take: 1 })
  if (!dispatch) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Refill reminder with id: ${req.params.id} was not found`)
  }
  if (!OPEN_DISPATCH_STATUSES.includes(dispatch.status as RefillDispatchStatus)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only reminders that haven't been sent can be cancelled.")
  }
  const updated = await service.updateRefillDispatches({
    id: dispatch.id,
    status: RefillDispatchStatus.CANCELLED,
    cancel_reason: "staff",
  })
  const config = await retrieveRefillConfig(req.scope, sellerId)
  res.json({
    refill_dispatch: toReviewDispatch(
      updated as unknown as Parameters<typeof toReviewDispatch>[0],
      await locationNamesOf(req.scope, sellerId, config.provider_id)
    ),
  })
}
