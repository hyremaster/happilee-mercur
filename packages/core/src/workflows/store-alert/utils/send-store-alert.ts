import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { IntegrationConnectionInput, MercurModules } from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"

/**
 * Placeholders of the store alert WhatsApp template, in order. The template
 * (one for every kind of alert) is named by STORE_ALERT_TEMPLATE and must be
 * approved in the project that sends it:
 *
 *   Alert for {{alert_for}}
 *   What happened: {{what_happened}}
 *   Effect: {{effect}}
 *   What to do: {{what_to_do}}
 *   Time: {{time}}
 */
export const STORE_ALERT_PARAMS = ["alert_for", "what_happened", "effect", "what_to_do", "time"] as const

export type StoreAlert = {
  /** The store's name, shown before the subject. */
  store_name: string
  /** What the alert is about: `refill reminders`. */
  subject: string
  what_happened: string
  effect: string
  what_to_do: string
  /** The store's own alert numbers (E.164). The ops numbers in STORE_ALERT_PHONES always get it too. */
  phones?: string[]
  /** The store's messaging connection, used when STORE_ALERT_API_KEY isn't set. */
  connection?: { provider_id: string; input: IntegrationConnectionInput }
  now?: Date
}

export type StoreAlertResult = {
  sent: number
  failed: number
  skipped?: "not_configured" | "no_recipients"
}

const E164 = /^\+[1-9]\d{7,14}$/
const MAX_VALUE_LENGTH = 300

/** One line: WhatsApp refuses new lines, tabs and long runs of spaces in template values. */
const cleanValue = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, MAX_VALUE_LENGTH) || "-"

/** `14 Dec 2026, 1:40 pm IST`. */
const alertTime = (now: Date) =>
  `${now.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })} IST`

const maskPhone = (phone: string) => `${phone.slice(0, 3)}…${phone.slice(-2)}`

/**
 * Send a WhatsApp alert about a store to its alert numbers and the ops
 * numbers. It goes out through a separate alerts project when
 * STORE_ALERT_API_KEY is set, otherwise through the store's own messaging
 * connection (`alert.connection`). Env:
 *
 * - STORE_ALERT_TEMPLATE: the alert template's id (required)
 * - STORE_ALERT_PHONES: ops numbers, comma separated
 * - STORE_ALERT_API_KEY: an alerts project's API key (optional)
 * - STORE_ALERT_PROVIDER: that project's messaging provider, default `happilee`
 * - STORE_ALERT_LANGUAGE: default `en`
 *
 * Never throws: an alert that can't go out is logged, and whatever raised it
 * carries on.
 */
export async function sendStoreAlert(container: MedusaContainer, alert: StoreAlert): Promise<StoreAlertResult> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const apiKey = process.env.STORE_ALERT_API_KEY?.trim()
  const template = process.env.STORE_ALERT_TEMPLATE?.trim()
  const sender = apiKey
    ? {
        provider_id: process.env.STORE_ALERT_PROVIDER?.trim() || "happilee",
        input: { credentials: { api_key: apiKey }, settings: {} },
      }
    : alert.connection
  if (!sender || !template) {
    logger.warn(`Store alert not sent (no STORE_ALERT_TEMPLATE, or no sender): ${alert.subject}`)
    return { sent: 0, failed: 0, skipped: "not_configured" }
  }

  const ops = (process.env.STORE_ALERT_PHONES ?? "").split(",").map((phone) => phone.trim())
  const recipients = [...new Set([...(alert.phones ?? []), ...ops])].filter((phone) => E164.test(phone))
  if (!recipients.length) {
    logger.warn(`Store alert not sent (no alert numbers): ${alert.subject}`)
    return { sent: 0, failed: 0, skipped: "no_recipients" }
  }

  const values: Record<(typeof STORE_ALERT_PARAMS)[number], string> = {
    alert_for: `${alert.store_name.trim() || "Your store"} – ${alert.subject}`,
    what_happened: alert.what_happened,
    effect: alert.effect,
    what_to_do: alert.what_to_do,
    time: alertTime(alert.now ?? new Date()),
  }
  const params = STORE_ALERT_PARAMS.map((name) => ({ name, value: cleanValue(values[name]) }))

  const integration = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
  const result: StoreAlertResult = { sent: 0, failed: 0 }
  for (const to of recipients) {
    try {
      await integration.sendMessagingTemplate(sender.provider_id, sender.input, {
        to,
        template,
        language: process.env.STORE_ALERT_LANGUAGE?.trim() || "en",
        params,
      })
      result.sent++
    } catch (e) {
      result.failed++
      logger.warn(`Store alert to ${maskPhone(to)} failed: ${(e as Error).message}`)
    }
  }
  return result
}
