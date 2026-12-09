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

type DispatchItem = { schedule_id: string; last_purchased_on: string }

// POST /vendor/refill-reminders/dispatches/:id/restore: undo a staff cancel.
// The reminder opens again (dry run or pending, as the store is set), unless
// the customer has bought again since or already has another one waiting.
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const service = req.scope.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const [dispatch] = await service.listRefillDispatches({ id: req.params.id, seller_id: sellerId }, { take: 1 })
  if (!dispatch) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Refill reminder with id: ${req.params.id} was not found`)
  }
  if (dispatch.status !== RefillDispatchStatus.CANCELLED || dispatch.cancel_reason !== "staff") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only reminders cancelled by staff can be restored.")
  }

  const items = (dispatch.items ?? []) as unknown as DispatchItem[]
  const schedules = items.length
    ? await service.listRefillSchedules({ id: items.map((item) => item.schedule_id) }, { take: null })
    : []
  const lastPurchase = new Map(schedules.map((s) => [s.id, s.last_purchased_on]))
  if (items.some((item) => (lastPurchase.get(item.schedule_id) ?? "") > item.last_purchased_on)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The customer has bought again since. The next calculation plans a new reminder."
    )
  }

  const [waiting] = await service.listRefillDispatches(
    { seller_id: sellerId, phone_e164: dispatch.phone_e164, status: OPEN_DISPATCH_STATUSES },
    { take: 1 }
  )
  if (waiting) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This customer already has a reminder waiting.")
  }

  const config = await retrieveRefillConfig(req.scope, sellerId)
  const updated = await service.updateRefillDispatches({
    id: dispatch.id,
    status: config.dry_run ? RefillDispatchStatus.DRY_RUN : RefillDispatchStatus.PENDING,
    cancel_reason: null,
    next_attempt_at: null,
  })
  res.json({
    refill_dispatch: toReviewDispatch(
      updated as unknown as Parameters<typeof toReviewDispatch>[0],
      await locationNamesOf(req.scope, sellerId, config.provider_id)
    ),
  })
}
