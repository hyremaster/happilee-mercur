import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  MercurModules,
  MessagingSendFailure,
  RefillDispatchStatus,
  RefillPreferenceStatus,
  RefillScheduleStatus,
} from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type RefillReminderModuleService from "../../../modules/refill-reminder/service"
import { sendStoreAlert } from "../../store-alert"
import { retrieveRefillConfig } from "./config"
import { locationNamesOf } from "./review"

const SEND_FLAG = "REFILL_REMINDER_SEND_ENABLED"
const ALLOWED_PHONES = "REFILL_REMINDER_ALLOWED_PHONES"
/**
 * How reminders go out: `broadcast` (one provider broadcast per run, shown in
 * its broadcast list) or `per_message` (one template message each). Broadcast
 * by default; a server can set REFILL_SEND_MODE=per_message, e.g. while its
 * messaging provider can't take broadcasts yet. Never a store setting. Per
 * message is also used when the provider can't broadcast at all.
 */
export type RefillSendMode = "broadcast" | "per_message"
export const REFILL_SEND_MODE: RefillSendMode = "broadcast"

/** REFILL_SEND_MODE from the server env; anything but `per_message` means the default. */
export const refillSendMode = (env: Record<string, string | undefined> = process.env): RefillSendMode =>
  env.REFILL_SEND_MODE?.trim().toLowerCase() === "per_message" ? "per_message" : REFILL_SEND_MODE

/** Refill reminders never go out as Marketing (cost, and stricter delivery rules). */
export const REFILL_ALLOWED_CATEGORIES = ["UTILITY"]

const BATCH = 50
/** Most reminders in one broadcast (Happilee takes up to 10,000 rows). */
const BROADCAST_MAX = 5000
/**
 * Happilee keeps a broadcast's key for 24 hours. A broadcast whose outcome is
 * still unknown after this long isn't retried: it may have gone out.
 */
const BROADCAST_KEY_TTL_MS = 20 * 60 * 60 * 1000
const MAX_ATTEMPTS = 3
/** A `sending` row older than this was left by a crash and goes back to `pending`. */
const STUCK_MS = 30 * 60 * 1000
const IST_OFFSET_MS = 330 * 60 * 1000

/**
 * Placeholder names the store's reminder template must use (D-057: name,
 * store or branch, last purchase date, refill due date; never a medicine).
 */
export const REFILL_TEMPLATE_PARAMS = ["customer_name", "store_name", "last_purchase_date", "refill_due_date"] as const

export type RefillSendSkip =
  | "send_disabled"
  | "disabled"
  | "dry_run"
  | "halted"
  | "no_messaging_provider"
  | "no_template"
  | "not_connected"
  | "outside_window"
  | "daily_cap"

export type RefillDispatchResult = {
  skipped?: RefillSendSkip
  sent: number
  retried: number
  failed: number
  /** No answer from the provider: recorded as sent without a message id, never resent. */
  unconfirmed: number
  cancelled: number
  recovered: number
  /** Pending reminders held back by REFILL_REMINDER_ALLOWED_PHONES. */
  not_allowed: number
  /** Sending stopped for the store on an account problem (see config.halted_reason). */
  halted?: boolean
  /** Broadcasts created in the messaging provider (send mode `broadcast`). */
  broadcasts?: number
}

/** Sending is off in every environment unless switched on (D-056). */
export const isRefillSendEnabled = (env: Record<string, string | undefined> = process.env) =>
  env[SEND_FLAG]?.trim().toLowerCase() === "true"

const normalizePhone = (value: string) => {
  const digits = value.replace(/[^\d]/g, "")
  return digits ? `+${digits}` : ""
}

/** When set, only these numbers get reminders (comma separated). */
export const allowedRefillPhones = (env: Record<string, string | undefined> = process.env): Set<string> | null => {
  const raw = env[ALLOWED_PHONES]?.trim()
  return raw ? new Set(raw.split(",").map(normalizePhone).filter(Boolean)) : null
}

const istMinuteOfDay = (now: Date) => {
  const local = new Date(now.getTime() + IST_OFFSET_MS)
  return local.getUTCHours() * 60 + local.getUTCMinutes()
}

const startOfIndianDay = (now: Date) => {
  const local = new Date(now.getTime() + IST_OFFSET_MS)
  local.setUTCHours(0, 0, 0, 0)
  return new Date(local.getTime() - IST_OFFSET_MS)
}

/** `refill-<ms>-<n>-<seller>`: unique per store, run and template. */
const broadcastKey = (sellerId: string, now: Date, n: number) => `refill-${now.getTime()}-${n}-${sellerId}`
const broadcastKeyTime = (key: string) => Number(/^refill-(\d+)-/.exec(key)?.[1] ?? 0)

/**
 * What store staff see in their broadcast list: `Refill reminders – 14 Dec 2026`
 * (India date), then `… – batch 2` and on for later broadcasts that day.
 */
const broadcastName = (now: Date, batch: number) => {
  const day = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
  return `Refill reminders – ${day}${batch > 1 ? ` – batch ${batch}` : ""}`
}

/** `2026-11-08` -> `8 Nov 2026`. */
const displayDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })

type DispatchRow = {
  id: string
  phone_e164: string
  greeting_name: string
  location_external_id: string | null
  due_on: string
  schedule_ids: string[]
  items: { schedule_id: string; last_purchased_on: string; confidence?: string }[]
  attempts: number
  broadcast_key: string | null
}

type TemplateParam = { name: string; value: string }
type QueuedReminder = { row: DispatchRow; template: string; params: TemplateParam[] }

type ScheduleRow = { id: string; last_purchased_on: string; unanswered: number; status: RefillScheduleStatus }

/**
 * Send a store's pending refill reminders (plan §7.2). Every gate must hold:
 * REFILL_REMINDER_SEND_ENABLED, reminders on and not in dry run, not halted,
 * a connected messaging integration and template, inside the sending hours
 * and under the daily cap. Runs once at a time per store.
 *
 * By default the reminders go out as one provider broadcast per template; per
 * message when the server sets REFILL_SEND_MODE=per_message or the provider
 * can't send broadcasts.
 */
export async function dispatchRefillReminders(
  container: MedusaContainer,
  input: DispatchInput
): Promise<RefillDispatchResult> {
  return container
    .resolve(Modules.LOCKING)
    .execute(`refill-reminders-dispatch:${input.seller_id}`, () => dispatch(container, input), { timeout: 600 })
}

type DispatchInput = {
  seller_id: string
  now?: Date
  /** Overrides the server's send mode (tests, or a caller that needs per-message sends). */
  send_mode?: RefillSendMode
}

async function dispatch(container: MedusaContainer, input: DispatchInput): Promise<RefillDispatchResult> {
  const now = input.now ?? new Date()
  const result: RefillDispatchResult = { sent: 0, retried: 0, failed: 0, unconfirmed: 0, cancelled: 0, recovered: 0, not_allowed: 0 }
  const skip = (skipped: RefillSendSkip) => ({ ...result, skipped })

  if (!isRefillSendEnabled()) {
    return skip("send_disabled")
  }
  const config = await retrieveRefillConfig(container, input.seller_id)
  if (!config.is_enabled) {
    return skip("disabled")
  }
  if (config.dry_run) {
    return skip("dry_run")
  }
  if (config.halted_reason) {
    return skip("halted")
  }
  if (!config.messaging_provider_id) {
    return skip("no_messaging_provider")
  }
  if (!config.template_name) {
    return skip("no_template")
  }
  const minute = istMinuteOfDay(now)
  if (minute < config.send_window_start_min || minute >= config.send_window_end_min) {
    return skip("outside_window")
  }
  const integration = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
  const connection = await integration.getConnectionInput(input.seller_id, config.messaging_provider_id)
  if (!connection) {
    return skip("not_connected")
  }

  const refill = container.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const scope = { seller_id: input.seller_id }
  const messagingProviderId = config.messaging_provider_id
  const broadcastMode =
    (input.send_mode ?? refillSendMode()) === "broadcast" && integration.supportsMessagingBroadcast(messagingProviderId)

  const stuck = await refill.listRefillDispatches(
    { ...scope, status: RefillDispatchStatus.SENDING, updated_at: { $lt: new Date(now.getTime() - STUCK_MS) } },
    { select: ["id"], take: null }
  )
  if (stuck.length) {
    await refill.updateRefillDispatches(stuck.map((d) => ({ id: d.id, status: RefillDispatchStatus.PENDING })))
  }
  result.recovered = stuck.length

  const [, sentToday] = await refill.listAndCountRefillDispatches(
    { ...scope, sent_at: { $gte: startOfIndianDay(now) } },
    { select: ["id"], take: 1 }
  )
  const room = config.daily_send_cap - sentToday
  if (room <= 0) {
    return skip("daily_cap")
  }

  const allowed = allowedRefillPhones()
  const pending = (await refill.listRefillDispatches(
    {
      ...scope,
      status: RefillDispatchStatus.PENDING,
      $or: [{ next_attempt_at: null }, { next_attempt_at: { $lte: now } }],
    },
    { order: { due_on: "ASC", created_at: "ASC" }, take: null }
  )) as unknown as DispatchRow[]
  const eligible = allowed ? pending.filter((d) => allowed.has(d.phone_e164)) : pending
  result.not_allowed = pending.length - eligible.length
  let candidates: DispatchRow[]
  if (broadcastMode) {
    // A broadcast whose outcome is unknown is retried whole, with its key.
    const retrying = eligible.filter((d) => d.broadcast_key)
    const fresh = eligible.filter((d) => !d.broadcast_key)
    candidates = [...retrying, ...fresh.slice(0, Math.max(0, Math.min(BROADCAST_MAX, room) - retrying.length))]
  } else {
    candidates = eligible.slice(0, Math.min(BATCH, room))
  }
  if (!candidates.length) {
    return result
  }
  // The lock only holds within one process without Redis: claim in the
  // database, and send only what this run got.
  const got = new Set(await refill.claimPendingRefillDispatches(candidates.map((d) => d.id)))
  const claimed = candidates.filter((d) => got.has(d.id))
  if (!claimed.length) {
    return result
  }

  const preferences = new Map(
    (
      await refill.listCustomerReminderPreferences(
        { ...scope, phone_e164: [...new Set(claimed.map((d) => d.phone_e164))] },
        { take: null }
      )
    ).map((p) => [p.phone_e164, p])
  )
  const schedules = new Map(
    (
      (await refill.listRefillSchedules(
        { ...scope, id: [...new Set(claimed.flatMap((d) => d.schedule_ids ?? []))] },
        { take: null }
      )) as unknown as ScheduleRow[]
    ).map((s) => [s.id, s])
  )
  const branchNames = await locationNamesOf(container, input.seller_id, config.provider_id)
  const { data: sellers } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "seller",
    fields: ["name"],
    filters: { id: input.seller_id },
  })
  const storeName = (sellers[0] as { name?: string } | undefined)?.name ?? ""

  /**
   * Sending just paused itself: alert the store's alert numbers and ops. A
   * template Meta moved to another category needs a different template;
   * anything else needs the problem in `reason` fixed. Never throws.
   */
  const alertPaused = async (reason: string, templateCategory?: string) => {
    try {
      const [, waiting] = await refill.listAndCountRefillDispatches(
        { ...scope, status: RefillDispatchStatus.PENDING },
        { select: ["id"], take: 1 }
      )
      await sendStoreAlert(container, {
        store_name: storeName,
        subject: "refill reminders",
        what_happened: reason,
        effect: `Refill reminders are paused. ${waiting} ${waiting === 1 ? "reminder is" : "reminders are"} waiting.`,
        what_to_do: templateCategory
          ? "Choose a Utility template in Settings > Refill reminders, then press Resume."
          : "Fix the problem above, then press Resume in Settings > Refill reminders.",
        phones: config.alert_phones,
        connection: { provider_id: messagingProviderId, input: connection },
        now,
      })
    } catch (e) {
      container.resolve(ContainerRegistrationKeys.LOGGER).warn(`Refill pause alert failed: ${(e as Error).message}`)
    }
  }

  const handled = new Set<string>()
  const markSent = async (
    dispatchRow: DispatchRow,
    messageId: string | null,
    note: string | null,
    broadcastId: string | null = null
  ) => {
    await refill.updateRefillDispatches({
      id: dispatchRow.id,
      status: RefillDispatchStatus.SENT,
      provider_id: config.messaging_provider_id,
      provider_message_id: messageId,
      provider_broadcast_id: broadcastId,
      sent_at: now,
      next_attempt_at: null,
      last_error: note,
    })
    const linked = (dispatchRow.schedule_ids ?? [])
      .map((id) => schedules.get(id))
      .filter((s): s is ScheduleRow => !!s)
    if (linked.length) {
      await refill.updateRefillSchedules(
        linked.map((s) => {
          const unanswered = s.unanswered + 1
          return {
            id: s.id,
            unanswered,
            ...(unanswered >= config.max_unanswered && s.status === RefillScheduleStatus.ACTIVE
              ? { status: RefillScheduleStatus.PAUSED, paused_reason: "no_response" }
              : {}),
          }
        })
      )
    }
  }

  /** Back to pending as if not tried this run; drops a key whose broadcast never started. */
  const release = (rows: DispatchRow[], keepKey: boolean) =>
    refill.updateRefillDispatches(
      rows.map((d) => ({
        id: d.id,
        status: RefillDispatchStatus.PENDING,
        attempts: d.attempts,
        ...(keepKey ? {} : { broadcast_key: null }),
      }))
    )

  /**
   * One broadcast per template (or per earlier key, when retrying one whose
   * outcome was unknown). The key is saved on the reminders before the call,
   * so a crash or timeout retries with the same key and can't send twice.
   */
  const sendBroadcasts = async (all: QueuedReminder[]) => {
    const groups = new Map<string, QueuedReminder[]>()
    const freshKeys = new Map<string, string>()
    for (const reminder of all) {
      let key = reminder.row.broadcast_key
      if (!key) {
        key = freshKeys.get(reminder.template) ?? broadcastKey(input.seller_id, now, freshKeys.size + 1)
        freshKeys.set(reminder.template, key)
      }
      groups.set(key, [...(groups.get(key) ?? []), reminder])
    }

    const sentTodayIn = await refill.listRefillDispatches(
      { ...scope, sent_at: { $gte: startOfIndianDay(now) }, provider_broadcast_id: { $ne: null } },
      { select: ["provider_broadcast_id"], take: null }
    )
    let batch = new Set(sentTodayIn.map((d) => d.provider_broadcast_id)).size

    const pendingGroups = [...groups.entries()]
    while (pendingGroups.length) {
      const [key, group] = pendingGroups.shift()!
      const rows = group.map((g) => g.row)
      if (rows.some((d) => !d.broadcast_key)) {
        await refill.updateRefillDispatches(rows.map((d) => ({ id: d.id, broadcast_key: key })))
      }
      if (now.getTime() - broadcastKeyTime(key) > BROADCAST_KEY_TTL_MS) {
        // Too old to retry safely: it may have gone out. Never resend.
        for (const row of rows) {
          await markSent(row, null, "No answer from the provider about this broadcast; check its broadcast list.")
        }
        result.unconfirmed += rows.length
        continue
      }

      try {
        const sent = await integration.sendMessagingBroadcast(messagingProviderId, connection, {
          name: broadcastName(now, ++batch),
          template: group[0].template,
          language: config.template_language,
          idempotency_key: key,
          tags: "refill_reminder",
          allowed_categories: REFILL_ALLOWED_CATEGORIES,
          recipients: group.map((g) => ({ to: g.row.phone_e164, params: g.params, contact_name: g.row.greeting_name })),
        })
        const refused = new Map(sent.failed.map((f) => [f.to, f.reason]))
        for (const row of rows) {
          const reason = refused.get(row.phone_e164)
          if (reason === undefined && sent.broadcast_id) {
            await markSent(row, null, null, sent.broadcast_id)
            result.sent++
          } else {
            await refill.updateRefillDispatches({
              id: row.id,
              status: RefillDispatchStatus.FAILED,
              provider_id: config.messaging_provider_id,
              last_error: (reason ?? "The provider refused the reminder.").slice(0, 500),
            })
            result.failed++
          }
        }
        if (sent.broadcast_id) {
          result.broadcasts = (result.broadcasts ?? 0) + 1
        }
      } catch (e) {
        const failure = e as MessagingSendFailure
        const message = (failure.message || "The broadcast could not be sent.").slice(0, 500)
        if (failure.broadcast_id) {
          // The provider created it, then failed: it may be sending. Never resend.
          for (const row of rows) {
            await markSent(row, null, message, failure.broadcast_id)
          }
          result.unconfirmed += rows.length
          continue
        }
        if (failure.halt) {
          // The account can't send: stop for this store, keep every reminder for later.
          await refill.updateRefillDispatches(rows.map((d) => ({ id: d.id, last_error: message })))
          await release([...rows, ...pendingGroups.flatMap(([, g]) => g.map((q) => q.row))], false)
          await refill.updateRefillReminderConfigs({ id: config.id as string, halted_reason: message })
          result.halted = true
          await alertPaused(message, failure.template_category)
          return
        }
        // Claiming counted this attempt already.
        const attempts = Math.max(...rows.map((d) => d.attempts)) + 1
        if (failure.retryable && attempts < MAX_ATTEMPTS) {
          await refill.updateRefillDispatches(
            rows.map((d) => ({
              id: d.id,
              status: RefillDispatchStatus.PENDING,
              next_attempt_at: new Date(now.getTime() + 15 * 2 ** attempts * 60 * 1000),
              last_error: message,
              // Keep the key while the broadcast may exist, so the retry can't send twice.
              ...(failure.unknown_outcome ? {} : { broadcast_key: null }),
            }))
          )
          result.retried += rows.length
          continue
        }
        if (failure.unknown_outcome) {
          for (const row of rows) {
            await markSent(row, null, message)
          }
          result.unconfirmed += rows.length
          continue
        }
        await refill.updateRefillDispatches(
          rows.map((d) => ({ id: d.id, status: RefillDispatchStatus.FAILED, last_error: message, broadcast_key: null }))
        )
        result.failed += rows.length
      }
    }
  }

  const queued: QueuedReminder[] = []
  for (const dispatchRow of claimed) {
    handled.add(dispatchRow.id)
    const attempts = dispatchRow.attempts + 1
    const preference = preferences.get(dispatchRow.phone_e164)
    if (preference?.status === RefillPreferenceStatus.OPTED_OUT || preference?.is_unreachable) {
      await refill.updateRefillDispatches({
        id: dispatchRow.id,
        status: RefillDispatchStatus.CANCELLED,
        cancel_reason: preference.is_unreachable ? "unreachable" : "opted_out",
      })
      result.cancelled++
      continue
    }
    const items = dispatchRow.items ?? []
    if (items.some((item) => (schedules.get(item.schedule_id)?.last_purchased_on ?? "") > item.last_purchased_on)) {
      await refill.updateRefillDispatches({
        id: dispatchRow.id,
        status: RefillDispatchStatus.CANCELLED,
        cancel_reason: "repurchased",
      })
      result.cancelled++
      continue
    }

    const lastPurchase = items.map((item) => item.last_purchased_on).sort().pop() ?? ""
    // Estimated from a single purchase: the store's softer template, if it has one.
    const template =
      (items.some((item) => item.confidence === "estimated") && config.estimated_template_name) || config.template_name
    // D-057: name, store/branch and last purchase date only; never a medicine.
    const params: TemplateParam[] = [
      { name: "customer_name", value: dispatchRow.greeting_name },
      {
        name: "store_name",
        value: (dispatchRow.location_external_id && branchNames.get(dispatchRow.location_external_id)) || storeName,
      },
      { name: "last_purchase_date", value: lastPurchase ? displayDate(lastPurchase) : "" },
      { name: "refill_due_date", value: displayDate(dispatchRow.due_on) },
    ]
    if (broadcastMode) {
      queued.push({ row: dispatchRow, template, params })
      continue
    }
    try {
      const sent = await integration.sendMessagingTemplate(config.messaging_provider_id, connection, {
        to: dispatchRow.phone_e164,
        template,
        language: config.template_language,
        params,
        contact_name: dispatchRow.greeting_name,
        buttons: [
          { id: "refill", payload: `REFILL:${dispatchRow.id}` },
          { id: "later", payload: `LATER:${dispatchRow.id}` },
          { id: "stop", payload: `STOP:${dispatchRow.id}` },
        ],
      })
      await markSent(dispatchRow, sent.message_id, null)
      result.sent++
    } catch (e) {
      const failure = e as MessagingSendFailure
      const message = (failure.message || "The message could not be sent.").slice(0, 500)
      if (failure.unknown_outcome) {
        // The provider may have sent it and can't drop a duplicate: count it as
        // sent (cooldown, daily cap) without a message id, and never resend.
        await markSent(dispatchRow, null, message)
        result.unconfirmed++
        continue
      }
      if (failure.halt) {
        // The account can't send (template, credit, access): stop for this store
        // and leave this reminder for when someone has fixed it.
        await refill.updateRefillDispatches({
          id: dispatchRow.id,
          status: RefillDispatchStatus.PENDING,
          attempts: dispatchRow.attempts,
          last_error: message,
        })
        await refill.updateRefillReminderConfigs({ id: config.id as string, halted_reason: message })
        result.halted = true
        await alertPaused(message)
        break
      }
      if (failure.retryable && attempts < MAX_ATTEMPTS) {
        await refill.updateRefillDispatches({
          id: dispatchRow.id,
          status: RefillDispatchStatus.PENDING,
          next_attempt_at: new Date(now.getTime() + 15 * 2 ** attempts * 60 * 1000),
          last_error: message,
        })
        result.retried++
        continue
      }
      await refill.updateRefillDispatches({
        id: dispatchRow.id,
        status: RefillDispatchStatus.FAILED,
        last_error: message,
      })
      if (failure.unreachable) {
        if (preference) {
          await refill.updateCustomerReminderPreferences({ id: preference.id, is_unreachable: true })
        } else {
          await refill.createCustomerReminderPreferences({
            ...scope,
            phone_e164: dispatchRow.phone_e164,
            is_unreachable: true,
            source: "send_failure",
          })
        }
      }
      result.failed++
    }
  }
  if (queued.length) {
    await sendBroadcasts(queued)
  }
  const untouched = claimed.filter((d) => !handled.has(d.id))
  if (untouched.length) {
    await refill.updateRefillDispatches(
      untouched.map((d) => ({ id: d.id, status: RefillDispatchStatus.PENDING, attempts: d.attempts }))
    )
  }
  return result
}
