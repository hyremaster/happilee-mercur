import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, RefillDispatchStatus } from "@mercurjs/types"

import type RefillReminderModuleService from "../../../../../../modules/refill-reminder/service"
import { locationNamesOf, retrieveRefillConfig, toReviewDispatch } from "../../../../../../workflows/refill-reminder"

// POST /vendor/refill-reminders/dispatches/:id/approve: let a reminder held for
// review be sent (or, in dry run, kept as a dry run).
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const service = req.scope.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const [dispatch] = await service.listRefillDispatches({ id: req.params.id, seller_id: sellerId }, { take: 1 })
  if (!dispatch) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Refill reminder with id: ${req.params.id} was not found`)
  }
  if (dispatch.status !== RefillDispatchStatus.REVIEW) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only reminders waiting for review can be approved.")
  }
  const config = await retrieveRefillConfig(req.scope, sellerId)
  const updated = await service.updateRefillDispatches({
    id: dispatch.id,
    status: config.dry_run ? RefillDispatchStatus.DRY_RUN : RefillDispatchStatus.PENDING,
    next_attempt_at: null,
  })
  res.json({
    refill_dispatch: toReviewDispatch(
      updated as unknown as Parameters<typeof toReviewDispatch>[0],
      await locationNamesOf(req.scope, sellerId, config.provider_id)
    ),
  })
}
