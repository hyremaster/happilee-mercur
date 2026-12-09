import { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type RefillReminderModuleService from "../modules/refill-reminder/service"
import { checkRefillReminderStatuses } from "../workflows/refill-reminder"

/**
 * Every 15 minutes, reads the delivery status of recently sent refill
 * reminders from each store's messaging provider (spaced out per message).
 */
export default async function checkRefillReminderStatusesJob(container: MedusaContainer) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const configs = await container
    .resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
    .listRefillReminderConfigs({ messaging_provider_id: { $ne: null } }, { select: ["seller_id"], take: null })

  for (const { seller_id } of configs) {
    try {
      const result = await checkRefillReminderStatuses(container, { seller_id })
      if (result.updated || result.errors) {
        logger.info(
          `check-refill-reminder-statuses: store ${seller_id}: ${result.checked} checked, ${result.updated} updated, ${result.errors} not answered.`
        )
      }
    } catch (e) {
      logger.error(`check-refill-reminder-statuses: store ${seller_id}: ${(e as Error).message}`)
    }
  }
}

export const config = {
  name: "check-refill-reminder-statuses",
  schedule: "*/15 * * * *",
}
