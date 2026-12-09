import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MercurModules, RefillScheduleStatus } from "@mercurjs/types"

import { addDaysTo } from "../../../../modules/refill-reminder/utils/cadence"
import type RefillReminderModuleService from "../../../../modules/refill-reminder/service"
import { istDate } from "../../../../workflows/integration/utils/sales-dates"
import { retrieveRefillConfig } from "../../../../workflows/refill-reminder"

// GET /vendor/refill-reminders/overview: whether reminders are on, list and
// schedule counts, reminders by status, and the last calculation. Counts only.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const service = req.scope.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const config = await retrieveRefillConfig(req.scope, sellerId)

  const items = await service.listRefillItems({ seller_id: sellerId }, { select: ["is_active"], take: null })
  const schedules = await service.listRefillSchedules(
    { seller_id: sellerId },
    { select: ["status", "next_due_on"], take: null }
  )
  const dispatches = await service.listRefillDispatches({ seller_id: sellerId }, { select: ["status"], take: null })

  const weekAhead = addDaysTo(istDate(new Date()), 7)
  const reminders: Record<string, number> = {}
  for (const d of dispatches) {
    reminders[d.status] = (reminders[d.status] ?? 0) + 1
  }

  res.json({
    overview: {
      is_enabled: config.is_enabled,
      dry_run: config.dry_run,
      provider_id: config.provider_id,
      chronic_items: items.length,
      active_chronic_items: items.filter((i) => i.is_active).length,
      schedules: schedules.length,
      due_within_7_days: schedules.filter(
        (s) => s.status === RefillScheduleStatus.ACTIVE && s.next_due_on <= weekAhead
      ).length,
      reminders,
      last_run: config.last_run,
    },
  })
}
