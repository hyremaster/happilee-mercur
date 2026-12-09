import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { MercurModules, MessagingDeliveryStatus, RefillDispatchStatus } from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type RefillReminderModuleService from "../../../modules/refill-reminder/service"

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
/** First check this long after sending. */
const FIRST_CHECK = 10 * MINUTE
/** Hourly for the first hours, then every 6 hours, until 48 hours after sending. */
const EARLY_PERIOD = 6 * HOUR
const EARLY_INTERVAL = HOUR
const LATE_INTERVAL = 6 * HOUR
const STOP_AFTER = 48 * HOUR
/** Lookups per store per run: each one is a provider API call. */
const BATCH = 100

const RANK: Record<string, number> = {
  [RefillDispatchStatus.SENT]: 1,
  [RefillDispatchStatus.DELIVERED]: 2,
  [RefillDispatchStatus.READ]: 3,
}

export type RefillStatusCheckResult = {
  checked: number
  updated: number
  /** Lookups the provider couldn't answer; tried again next time. */
  errors: number
}

type SentRow = {
  id: string
  status: RefillDispatchStatus
  provider_id: string | null
  provider_message_id: string | null
  sent_at: Date | string | null
  status_checked_at: Date | string | null
}

const time = (value: Date | string | null) => (value ? new Date(value).getTime() : null)

/** Whether a sent reminder's status is worth another (paid) lookup now. */
export function isStatusCheckDue(row: Pick<SentRow, "sent_at" | "status_checked_at">, now: Date): boolean {
  const sent = time(row.sent_at)
  if (sent === null) {
    return false
  }
  const age = now.getTime() - sent
  if (age < FIRST_CHECK || age > STOP_AFTER) {
    return false
  }
  const checked = time(row.status_checked_at)
  if (checked === null) {
    return true
  }
  return now.getTime() - checked >= (age < EARLY_PERIOD ? EARLY_INTERVAL : LATE_INTERVAL)
}

/** Statuses only move forward; a failure can follow sent or delivered, never read. */
export function nextDispatchStatus(
  current: RefillDispatchStatus,
  reported: MessagingDeliveryStatus | null
): RefillDispatchStatus | null {
  if (!reported) {
    return null
  }
  if (reported === "failed") {
    return current === RefillDispatchStatus.READ ? null : RefillDispatchStatus.FAILED
  }
  const next = reported as unknown as RefillDispatchStatus
  return (RANK[next] ?? 0) > (RANK[current] ?? 0) ? next : null
}

/**
 * Read the delivery status of a store's recently sent refill reminders from
 * the messaging provider (sent -> delivered -> read, or failed). Spaced out,
 * since each lookup is a provider API call. Runs once at a time per store.
 */
export async function checkRefillReminderStatuses(
  container: MedusaContainer,
  input: { seller_id: string; now?: Date }
): Promise<RefillStatusCheckResult> {
  return container
    .resolve(Modules.LOCKING)
    .execute(`refill-reminders-status:${input.seller_id}`, () => check(container, input), { timeout: 600 })
}

async function check(container: MedusaContainer, input: { seller_id: string; now?: Date }): Promise<RefillStatusCheckResult> {
  const now = input.now ?? new Date()
  const result: RefillStatusCheckResult = { checked: 0, updated: 0, errors: 0 }
  const refill = container.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const integration = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)

  const rows = (await refill.listRefillDispatches(
    {
      seller_id: input.seller_id,
      status: [RefillDispatchStatus.SENT, RefillDispatchStatus.DELIVERED],
      sent_at: { $gte: new Date(now.getTime() - STOP_AFTER) },
    },
    { order: { sent_at: "ASC" }, take: null }
  )) as unknown as SentRow[]
  const due = rows.filter((row) => row.provider_id && row.provider_message_id && isStatusCheckDue(row, now)).slice(0, BATCH)

  const connections = new Map<string, Awaited<ReturnType<IntegrationModuleService["getConnectionInput"]>>>()
  for (const row of due) {
    const providerId = row.provider_id as string
    if (!connections.has(providerId)) {
      connections.set(providerId, await integration.getConnectionInput(input.seller_id, providerId))
    }
    const connection = connections.get(providerId)
    if (!connection) {
      continue
    }
    result.checked++
    let reported: MessagingDeliveryStatus | null
    try {
      reported = await integration.getMessagingStatus(providerId, connection, row.provider_message_id as string)
    } catch {
      result.errors++
      await refill.updateRefillDispatches({ id: row.id, status_checked_at: now })
      continue
    }
    const next = nextDispatchStatus(row.status, reported)
    await refill.updateRefillDispatches({ id: row.id, status_checked_at: now, ...(next ? { status: next } : {}) })
    if (next) {
      result.updated++
    }
  }
  return result
}
