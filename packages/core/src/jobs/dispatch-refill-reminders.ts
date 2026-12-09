import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type RefillReminderModuleService from "../modules/refill-reminder/service"
import { dispatchRefillReminders, isRefillSendEnabled } from "../workflows/refill-reminder"

/**
 * Sends pending refill reminders every 15 minutes for stores with reminders on
 * and dry run off. Does nothing unless REFILL_REMINDER_SEND_ENABLED=true
 * (D-056); each store's own gates are checked in dispatchRefillReminders.
 */
export default async function dispatchRefillRemindersJob(container: MedusaContainer) {
  if (!isRefillSendEnabled()) {
    return
  }
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const configs = await container
    .resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
    .listRefillReminderConfigs({ is_enabled: true, dry_run: false }, { select: ["seller_id"], take: null })

  for (const { seller_id } of configs) {
    try {
      const result = await dispatchRefillReminders(container, { seller_id })
      if (result.sent || result.failed || result.retried || result.cancelled) {
        logger.info(
          `dispatch-refill-reminders: store ${seller_id}: ${result.sent} sent, ${result.retried} to retry, ${result.failed} failed, ${result.cancelled} cancelled.`
        )
      }
    } catch (e) {
      logger.error(`dispatch-refill-reminders: store ${seller_id}: ${(e as Error).message}`)
    }
  }
}

export const config = {
  name: "dispatch-refill-reminders",
  schedule: "*/15 * * * *",
}
