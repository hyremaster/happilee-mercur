import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  IntegrationItemDoseForm,
  MercurModules,
  RefillConsentMode,
  RefillDispatchStatus,
  RefillPreferenceStatus,
  RefillScheduleStatus,
  RefillSinglePurchaseMode,
} from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import {
  addDaysTo,
  CadenceSchedule,
  computeCadence,
  daysBetween,
  DoseForm,
  estimatedStageCycle,
  MERGE_DAYS,
  SinglePurchaseEstimate,
} from "../../../modules/refill-reminder/utils/cadence"
import type RefillReminderModuleService from "../../../modules/refill-reminder/service"
import { istDate } from "../../integration/utils/sales-dates"
import { retrieveRefillConfig } from "./config"

export type RefillComputeTrigger = "sales_synced" | "manual"

export type RefillComputeResult = {
  at: string
  trigger: RefillComputeTrigger
  today: string
  /** Set when the run did nothing. */
  skipped?: "disabled" | "no_provider" | "already_today"
  schedules: number
  /** Phones with a refill due within the lead days. */
  due: number
  created: number
  cancelled: number
  converted: number
  /** Reminders held for review, released to the sender because review is off now. */
  released: number
  skipped_by_reason: Record<string, number>
}

/** Days after a sent reminder in which a purchase counts as a conversion. */
const CONVERSION_DAYS = 7
const OPEN_STATUSES = [
  RefillDispatchStatus.DRY_RUN,
  RefillDispatchStatus.REVIEW,
  RefillDispatchStatus.PENDING,
  RefillDispatchStatus.SENDING,
]
/** Days each tablet lasts for the first and second single-purchase reminder. */
const DAYS_PER_UNIT: Record<Exclude<RefillSinglePurchaseMode, RefillSinglePurchaseMode.OFF>, [number, number]> = {
  [RefillSinglePurchaseMode.TWICE_THEN_ONCE_DAILY]: [0.5, 1],
  [RefillSinglePurchaseMode.ONCE_DAILY_THEN_LATER]: [1, 1.5],
}
const CHUNK = 1000
/**
 * An estimate is a guess: when its date is this many days gone with no
 * purchase, the customer most likely buys elsewhere or stopped. Repeat buyers
 * lapse after the store's own limit.
 */
const ESTIMATED_LAPSE_DAYS = 14
/**
 * Bills on more than this share of the lookback days: a business, clinic or
 * staff phone, not one household.
 */
const BUSINESS_BILL_DAY_SHARE = 1 / 3

/**
 * A provider's dose form as days of supply: a typical day is 1 tablet or
 * capsule, or 15 insulin units (the median of repeat insulin buyers). An
 * opened insulin pen lasts at most 28 days. Capsule packs bought as 10 or
 * more count single capsules.
 */
const toDoseForm = (form: IntegrationItemDoseForm): DoseForm => {
  switch (form.kind) {
    case "insulin":
      return { doses_per_unit: form.units_per_pack, daily_dose: 15, max_days_per_unit: 28 }
    case "inhaler_capsule":
      return { doses_per_unit: form.doses_per_pack, daily_dose: 1, loose_from: 10 }
    default:
      return { doses_per_unit: 1, daily_dose: 1 }
  }
}
const SENT_STATUSES = [RefillDispatchStatus.SENT, RefillDispatchStatus.DELIVERED, RefillDispatchStatus.READ]

type ScheduleRow = CadenceSchedule & {
  id: string
  status: RefillScheduleStatus
  unanswered: number
  snoozed_until: string | null
  last_skip_reason: string | null
}

type DispatchItem = {
  schedule_id: string
  group_key: string
  item_external_ids: string[]
  item_names: string[]
  last_purchased_on: string
  cycle_days: number
  confidence: string
  next_due_on: string
}

type DispatchRow = {
  id: string
  phone_e164: string
  status: RefillDispatchStatus
  items: DispatchItem[]
  sent_at: Date | string | null
  converted_at: Date | string | null
}

const keyOf = (s: { phone_e164: string; patient_key: string; group_key: string }) =>
  `${s.phone_e164}\u0000${s.patient_key}\u0000${s.group_key}`

const dateOf = (value: Date | string) => istDate(new Date(value))

/**
 * Recompute a store's refill schedules from walk-in sales and build the
 * reminders due now (plan §6.4). Sends nothing: new reminders are `dry_run`
 * in dry run, otherwise `pending` for the sender (R3), which has its own
 * switches (D-056). Runs once at a time per store.
 */
export async function computeRefillReminders(
  container: MedusaContainer,
  input: {
    seller_id: string
    trigger: RefillComputeTrigger
    /** The provider whose sales changed; other providers' syncs are ignored. */
    provider_id?: string
    now?: Date
  }
): Promise<RefillComputeResult> {
  return container
    .resolve(Modules.LOCKING)
    .execute(`refill-reminders-compute:${input.seller_id}`, () => compute(container, input), { timeout: 600 })
}

async function compute(
  container: MedusaContainer,
  input: { seller_id: string; trigger: RefillComputeTrigger; provider_id?: string; now?: Date }
): Promise<RefillComputeResult> {
  const now = input.now ?? new Date()
  const today = istDate(now)
  const result: RefillComputeResult = {
    at: now.toISOString(),
    trigger: input.trigger,
    today,
    schedules: 0,
    due: 0,
    created: 0,
    cancelled: 0,
    converted: 0,
    released: 0,
    skipped_by_reason: {},
  }

  const config = await retrieveRefillConfig(container, input.seller_id)
  if (!config.is_enabled || !config.id) {
    return { ...result, skipped: "disabled" }
  }
  if (!config.provider_id || (input.provider_id && input.provider_id !== config.provider_id)) {
    return { ...result, skipped: "no_provider" }
  }
  const lastRun = config.last_run as { today?: string; trigger?: string } | null
  if (input.trigger === "sales_synced" && lastRun?.today === today && lastRun.trigger === "sales_synced") {
    return { ...result, skipped: "already_today" }
  }

  const refill = container.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const integration = container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
  const scope = { seller_id: input.seller_id, provider_id: config.provider_id }

  // 1. Schedules from sales of usable chronic items.
  const items = (await refill.listRefillItems({ ...scope, is_active: true }, { take: null })).filter(
    (item) => !item.flag || item.allow_sensitive
  )
  const itemNames = new Map(items.map((item) => [item.item_external_id, item.item_name]))
  const lines = (
    await integration.listReachableSaleLines(
      scope,
      items.map((item) => item.item_external_id),
      addDaysTo(today, -config.lookback_days)
    )
  ).filter((line) => {
    if (config.excluded_location_ids.includes(line.location_external_id)) {
      return false
    }
    return !Object.entries(config.excluded_attributes).some(([key, values]) =>
      values.includes(String(line.attributes?.[key] ?? ""))
    )
  })

  // Single-purchase estimates turn quantities into days, so they need each item's dose form.
  const mode = config.single_purchase_mode
  let singlePurchase: SinglePurchaseEstimate | undefined
  const doseForms = new Map<string, DoseForm>()
  if (mode && mode !== RefillSinglePurchaseMode.OFF) {
    singlePurchase = {
      days_per_unit: DAYS_PER_UNIT[mode],
      min_quantity: config.single_purchase_min_quantity,
      min_gap_days: config.cooldown_days,
    }
    const ids = items.filter((item) => !item.default_cycle_days).map((item) => item.item_external_id)
    for (let i = 0; i < ids.length; i += CHUNK) {
      const staged = (await integration.listIntegrationExternalItems(
        { ...scope, external_id: ids.slice(i, i + CHUNK) },
        { select: ["external_id", "name", "attributes"], take: null }
      )) as { external_id: string; name: string; attributes: Record<string, unknown> | null }[]
      for (const item of staged) {
        const form = integration.getDoseForm(config.provider_id, item)
        if (form) {
          doseForms.set(item.external_id, toDoseForm(form))
        }
      }
    }
  }

  const derived = computeCadence(
    lines,
    items.map((item) => ({
      item_external_id: item.item_external_id,
      group_key: item.group_key ?? item.item_external_id,
      default_cycle_days: item.default_cycle_days,
      dose_form: doseForms.get(item.item_external_id),
    })),
    {
      min_cycle_days: config.min_cycle_days,
      max_cycle_days: config.max_cycle_days,
      ...(singlePurchase ? { single_purchase: singlePurchase } : {}),
    }
  )

  const names = new Map<string, Map<string, string>>()
  for (const line of lines) {
    const name = line.customer_name?.trim()
    if (name) {
      const seen = names.get(line.phone_e164) ?? new Map<string, string>()
      seen.set(name.toLowerCase(), seen.get(name.toLowerCase()) ?? name)
      names.set(line.phone_e164, seen)
    }
  }

  const existing = new Map(
    ((await refill.listRefillSchedules({ seller_id: input.seller_id }, { take: null })) as unknown as ScheduleRow[]).map(
      (s) => [keyOf(s), s]
    )
  )
  const toCreate: Record<string, unknown>[] = []
  const toUpdate: Record<string, unknown>[] = []
  const derivedKeys = new Set<string>()
  for (const s of derived) {
    const key = keyOf(s)
    derivedKeys.add(key)
    const current = existing.get(key)
    if (s.stage_cycle_days) {
      // One stage per reminder sent since this purchase (`unanswered` restarts on a purchase).
      const sent = current && current.last_purchased_on === s.last_purchased_on ? current.unanswered : 0
      s.cycle_days = estimatedStageCycle(s.stage_cycle_days, s.last_purchased_on, sent, today)
      s.next_due_on = addDaysTo(s.last_purchased_on, s.cycle_days)
    }
    const fields = {
      item_external_ids: s.item_external_ids,
      last_location_external_id: s.last_location_external_id,
      last_purchased_on: s.last_purchased_on,
      last_quantity: s.last_quantity,
      events: s.events,
      cycle_days: s.cycle_days,
      confidence: s.confidence,
      next_due_on: s.next_due_on,
    }
    if (!current) {
      toCreate.push({ seller_id: input.seller_id, phone_e164: s.phone_e164, patient_key: s.patient_key, group_key: s.group_key, ...fields })
      continue
    }
    // A new purchase: the customer is buying again, so unanswered reminders no longer count.
    const repurchased = s.last_purchased_on > current.last_purchased_on
    toUpdate.push({
      id: current.id,
      ...fields,
      ...(repurchased ? { unanswered: 0 } : {}),
      ...(repurchased && current.status === RefillScheduleStatus.PAUSED
        ? { status: RefillScheduleStatus.ACTIVE, paused_reason: null }
        : {}),
    })
  }
  if (toCreate.length) {
    await refill.createRefillSchedules(toCreate)
  }
  if (toUpdate.length) {
    await refill.updateRefillSchedules(toUpdate)
  }
  const stale = [...existing.entries()]
    .filter(([key, s]) => !derivedKeys.has(key) && s.status !== RefillScheduleStatus.STOPPED)
    .map(([, s]) => s.id)
  if (stale.length) {
    await refill.deleteRefillSchedules(stale)
  }

  const schedules = (await refill.listRefillSchedules({ seller_id: input.seller_id }, { take: null })) as unknown as ScheduleRow[]
  const scheduleById = new Map(schedules.map((s) => [s.id, s]))
  result.schedules = schedules.length

  // The newest purchase of each medicine on a phone, whichever customer code
  // it was billed to: one person often has two codes, so an older schedule on
  // the same phone is covered by a newer refill. Bills within a week of a
  // refill's first are part of it, not a new one.
  const medicineOf = (phone: string, groupKey: string) => `${phone}\u0000${groupKey}`
  const groupOf = new Map(items.map((item) => [item.item_external_id, item.group_key ?? item.item_external_id]))
  const latestBought = new Map<string, string>()
  const noteBought = (phone: string, groupKey: string, date: string) => {
    const key = medicineOf(phone, groupKey)
    if ((latestBought.get(key) ?? "") < date) {
      latestBought.set(key, date)
    }
  }
  for (const line of lines) {
    noteBought(line.phone_e164, groupOf.get(line.item_external_id) ?? line.item_external_id, line.bill_date)
  }
  for (const s of schedules) {
    noteBought(s.phone_e164, s.group_key, s.last_purchased_on)
  }
  const boughtAgainAfter = (phone: string, groupKey: string, since: string) => {
    const latest = latestBought.get(medicineOf(phone, groupKey))
    return latest && daysBetween(since, latest) >= MERGE_DAYS ? latest : null
  }
  const superseded = (s: ScheduleRow) => boughtAgainAfter(s.phone_e164, s.group_key, s.last_purchased_on) !== null

  // Long overdue: the customer has likely stopped, switched or buys elsewhere.
  // Not reminded until they buy again. 0 turns this off.
  const lapsedBefore = config.lapse_after_days > 0 ? addDaysTo(today, -config.lapse_after_days) : null
  const estimateLapsedBefore =
    config.lapse_after_days > 0 ? addDaysTo(today, -Math.min(config.lapse_after_days, ESTIMATED_LAPSE_DAYS)) : null
  const lapsed = (s: ScheduleRow) => {
    const before = s.confidence === "estimated" ? estimateLapsedBefore : lapsedBefore
    return before !== null && s.next_due_on < before
  }

  const dueBy = addDaysTo(today, config.lead_days)
  const includeBy = addDaysTo(dueBy, config.consolidation_days)

  // 2. Close earlier reminders.
  const dispatches = (await refill.listRefillDispatches(
    { seller_id: input.seller_id, status: [...OPEN_STATUSES, ...SENT_STATUSES] },
    { take: null }
  )) as unknown as DispatchRow[]
  const openPhones = new Set<string>()
  const cooldownPhones = new Set<string>()
  const cancellations: Record<string, unknown>[] = []
  const releases: Record<string, unknown>[] = []
  const conversions: Record<string, unknown>[] = []
  for (const dispatch of dispatches) {
    const purchasesAfter = (dispatch.items ?? [])
      .map((item) => {
        const ownSchedule = scheduleById.get(item.schedule_id)?.last_purchased_on ?? ""
        const anyCode = boughtAgainAfter(dispatch.phone_e164, item.group_key, item.last_purchased_on) ?? ""
        return { item, boughtOn: ownSchedule > anyCode ? ownSchedule : anyCode }
      })
      .filter(({ item, boughtOn }) => boughtOn > item.last_purchased_on)
    if (OPEN_STATUSES.includes(dispatch.status)) {
      // None of its medicines has a schedule any more: e.g. reminders for
      // customers who bought once were turned off after it was created.
      const unscheduled = !(dispatch.items ?? []).some((item) => scheduleById.has(item.schedule_id))
      if (purchasesAfter.length) {
        cancellations.push({ id: dispatch.id, status: RefillDispatchStatus.CANCELLED, cancel_reason: "repurchased" })
      } else if (dispatch.status === RefillDispatchStatus.DRY_RUN && !config.dry_run) {
        // Dry run is off now: this listing would never be sent, and it would
        // hold back the real reminder for the phone. Replace it in this run.
        cancellations.push({ id: dispatch.id, status: RefillDispatchStatus.CANCELLED, cancel_reason: "trial_run_ended" })
      } else if (unscheduled) {
        cancellations.push({ id: dispatch.id, status: RefillDispatchStatus.CANCELLED, cancel_reason: "no_schedule" })
      } else if (
        dispatch.status !== RefillDispatchStatus.SENDING &&
        (dispatch.items ?? []).every((item) => {
          const current = scheduleById.get(item.schedule_id)
          return !current || lapsed(current)
        })
      ) {
        // Every medicine is overdue too long now (e.g. waiting since before a
        // shorter limit): the customer has likely moved on. Don't send it.
        cancellations.push({ id: dispatch.id, status: RefillDispatchStatus.CANCELLED, cancel_reason: "lapsed" })
      } else if (
        dispatch.status !== RefillDispatchStatus.SENDING &&
        (dispatch.items ?? []).every((item) => (scheduleById.get(item.schedule_id)?.next_due_on ?? "") > includeBy)
      ) {
        // No medicine is due any more (e.g. the estimated dose changed): it
        // would arrive early. A new one is made when they are due.
        cancellations.push({ id: dispatch.id, status: RefillDispatchStatus.CANCELLED, cancel_reason: "not_due" })
      } else {
        if (dispatch.status === RefillDispatchStatus.REVIEW && !config.review_estimated && !config.dry_run) {
          // Review is off now: release it as the Approve button would, rather
          // than leave it waiting for an approval nobody is asked for.
          releases.push({ id: dispatch.id, status: RefillDispatchStatus.PENDING, next_attempt_at: null })
        }
        openPhones.add(dispatch.phone_e164)
      }
      continue
    }
    if (dispatch.sent_at) {
      const sentOn = dateOf(dispatch.sent_at)
      if (daysBetween(sentOn, today) < config.cooldown_days) {
        cooldownPhones.add(dispatch.phone_e164)
      }
      if (!dispatch.converted_at) {
        const converted = purchasesAfter
          .map(({ boughtOn }) => boughtOn)
          .filter((date) => date >= sentOn && daysBetween(sentOn, date) <= CONVERSION_DAYS)
          .sort()[0]
        if (converted) {
          conversions.push({ id: dispatch.id, converted_at: new Date(`${converted}T00:00:00Z`) })
        }
      }
    }
  }
  if (cancellations.length) {
    await refill.updateRefillDispatches(cancellations)
  }
  if (conversions.length) {
    await refill.updateRefillDispatches(conversions)
  }
  if (releases.length) {
    await refill.updateRefillDispatches(releases)
  }
  result.cancelled = cancellations.length
  result.converted = conversions.length
  result.released = releases.length

  // A reminder staff cancelled stays cancelled for that purchase: its items
  // come back only once the customer has bought them again.
  const staffCancelled = new Set(
    (
      (await refill.listRefillDispatches(
        { seller_id: input.seller_id, status: RefillDispatchStatus.CANCELLED, cancel_reason: "staff" },
        { take: null }
      )) as unknown as DispatchRow[]
    ).flatMap((d) => (d.items ?? []).map((item) => `${item.schedule_id}\u0000${item.last_purchased_on}`))
  )
  const cancelledByStaff = (s: ScheduleRow) => staffCancelled.has(`${s.id}\u0000${s.last_purchased_on}`)

  // 3-6. Reminders due now, one per phone.
  const preferences = new Map(
    (await refill.listCustomerReminderPreferences({ seller_id: input.seller_id }, { take: null })).map((p) => [
      p.phone_e164,
      p,
    ])
  )
  const byPhone = new Map<string, ScheduleRow[]>()
  for (const s of schedules) {
    if (s.status !== RefillScheduleStatus.ACTIVE || (s.snoozed_until && s.snoozed_until > today) || superseded(s)) {
      continue
    }
    byPhone.set(s.phone_e164, [...(byPhone.get(s.phone_e164) ?? []), s])
  }

  const duePhones = [...byPhone].filter(([, list]) => list.some((s) => s.next_due_on <= dueBy)).map(([phone]) => phone)
  const billDays = new Map<string, number>()
  const lookbackFrom = addDaysTo(today, -config.lookback_days)
  for (let i = 0; i < duePhones.length; i += CHUNK) {
    const counts = await integration.countBillDaysByPhone(scope, duePhones.slice(i, i + CHUNK), lookbackFrom)
    counts.forEach((days, phone) => billDays.set(phone, days))
  }
  const business = (phone: string) => (billDays.get(phone) ?? 0) > config.lookback_days * BUSINESS_BILL_DAY_SHARE

  const skipUpdates: Record<string, unknown>[] = []
  const newDispatches: Record<string, unknown>[] = []
  for (const [phone, phoneSchedules] of byPhone) {
    const dueAll = phoneSchedules.filter((s) => s.next_due_on <= dueBy)
    if (!dueAll.length) {
      continue
    }
    const due = dueAll.filter((s) => !lapsed(s))
    result.due++
    const preference = preferences.get(phone)
    const reason =
      preference?.status === RefillPreferenceStatus.OPTED_OUT
        ? "opted_out"
        : business(phone)
          ? "business_phone"
          : preference?.is_unreachable
          ? "unreachable"
          : config.consent_mode === RefillConsentMode.OPT_IN && preference?.status !== RefillPreferenceStatus.OPTED_IN
            ? "not_opted_in"
            : preference?.snoozed_until && preference.snoozed_until > today
              ? "snoozed"
              : cooldownPhones.has(phone)
                ? "cooldown"
                : openPhones.has(phone)
                  ? "open_reminder"
                  : !due.length
                    ? "lapsed"
                    : due.every(cancelledByStaff)
                    ? "cancelled_by_staff"
                    : null
    if (reason) {
      result.skipped_by_reason[reason] = (result.skipped_by_reason[reason] ?? 0) + 1
      skipUpdates.push(...dueAll.map((s) => ({ id: s.id, last_skip_reason: reason })))
      continue
    }
    skipUpdates.push(...dueAll.filter(lapsed).map((s) => ({ id: s.id, last_skip_reason: "lapsed" })))

    const included = phoneSchedules
      .filter((s) => s.next_due_on <= includeBy && !cancelledByStaff(s) && !lapsed(s))
      .sort((a, b) => a.next_due_on.localeCompare(b.next_due_on))
    const latest = [...included].sort((a, b) => b.last_purchased_on.localeCompare(a.last_purchased_on))[0]
    const phoneNames = [...(names.get(phone)?.values() ?? [])]
    newDispatches.push({
      seller_id: input.seller_id,
      phone_e164: phone,
      greeting_name: phoneNames.length === 1 ? phoneNames[0] : "Customer",
      location_external_id: latest.last_location_external_id,
      schedule_ids: included.map((s) => s.id),
      items: included.map(
        (s): DispatchItem => ({
          schedule_id: s.id,
          group_key: s.group_key,
          item_external_ids: s.item_external_ids,
          item_names: s.item_external_ids.map((id) => itemNames.get(id) ?? id),
          last_purchased_on: s.last_purchased_on,
          cycle_days: s.cycle_days,
          confidence: s.confidence,
          next_due_on: s.next_due_on,
        })
      ),
      due_on: included[0].next_due_on,
      status: config.dry_run
        ? RefillDispatchStatus.DRY_RUN
        : config.review_estimated && included.some((s) => s.confidence === "estimated")
          ? RefillDispatchStatus.REVIEW
          : RefillDispatchStatus.PENDING,
    })
    skipUpdates.push(...included.filter((s) => s.last_skip_reason).map((s) => ({ id: s.id, last_skip_reason: null })))
  }
  if (newDispatches.length) {
    await refill.createRefillDispatches(newDispatches)
  }
  if (skipUpdates.length) {
    await refill.updateRefillSchedules(skipUpdates)
  }
  result.created = newDispatches.length

  await refill.replaceRefillReminderConfig({ id: config.id, last_run: { ...result } })
  return result
}
