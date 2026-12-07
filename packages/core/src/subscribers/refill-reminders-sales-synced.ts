import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { IntegrationWorkflowEvents } from "../workflows/events"
import { computeRefillReminders } from "../workflows/refill-reminder"

type SalesSyncedPayload = { seller_id: string; provider_id: string; stream: string; run_id: string }

/**
 * Recomputes a store's refill reminders after its walk-in sales were synced,
 * at most once per store per day (India). Does nothing while reminders are
 * off or come from another provider's sales.
 */
export default async function refillRemindersSalesSyncedHandler({
  event,
  container,
}: SubscriberArgs<SalesSyncedPayload>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const result = await computeRefillReminders(container, {
      seller_id: event.data.seller_id,
      trigger: "sales_synced",
      provider_id: event.data.provider_id,
    })
    if (!result.skipped) {
      logger.info(
        `Refill reminders for store ${event.data.seller_id}: ${result.schedules} schedules, ${result.due} due, ${result.created} reminders, ${result.cancelled} cancelled.`
      )
    }
  } catch (e) {
    logger.error(`Refill reminder calculation failed for store ${event.data.seller_id}: ${(e as Error).message}`)
  }
}

export const config: SubscriberConfig = {
  event: IntegrationWorkflowEvents.SALES_SYNCED,
}
