import { DeliverySlotPromiseType } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  addDaysToDateString,
  computeRemainingCapacity,
  localDateInTimezone,
  localDateTimeToUtc,
  localTimeInTimezone,
  weekdayOfDate,
} from "./capacity"
import {
  buildWithin12hSlotKey,
  isValidTimeString,
  timeToMinutes,
} from "./slot-key"

export type OpeningHoursInterval = {
  open: string
  close: string
}

export type WeekdayKey = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"

export type WeeklyOpeningHours = Partial<Record<WeekdayKey, OpeningHoursInterval[]>>

export const DEFAULT_PREP_MINUTES = 45
export const WITHIN_12H_HOURS = 12
export const DEFAULT_OPENING_INTERVAL: OpeningHoursInterval = {
  open: "09:00",
  close: "21:00",
}

const WEEKDAY_KEYS: readonly WeekdayKey[] = [
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
]

function isInterval(value: unknown): value is OpeningHoursInterval {
  if (!value || typeof value !== "object") {
    return false
  }
  const c = value as Record<string, unknown>
  return (
    typeof c.open === "string" &&
    typeof c.close === "string" &&
    isValidTimeString(c.open) &&
    isValidTimeString(c.close, true) &&
    timeToMinutes(c.close) > timeToMinutes(c.open)
  )
}

export function parseOpeningHours(
  raw: Record<string, unknown> | null | undefined
): WeeklyOpeningHours | null {
  if (!raw || typeof raw !== "object") {
    return null
  }
  const out: WeeklyOpeningHours = {}
  let hasAnyKey = false
  for (const key of WEEKDAY_KEYS) {
    if (Array.isArray(raw[key])) {
      hasAnyKey = true
      out[key] = (raw[key] as unknown[])
        .filter(isInterval)
        .sort((a, b) => timeToMinutes(a.open) - timeToMinutes(b.open))
    }
  }
  return hasAnyKey ? out : null
}

function intervalsForDate(
  date: string,
  openingHours: WeeklyOpeningHours | null,
  closedDates: Set<string>
): OpeningHoursInterval[] {
  if (closedDates.has(date)) {
    return []
  }
  if (!openingHours) {
    return [DEFAULT_OPENING_INTERVAL]
  }
  const key = WEEKDAY_KEYS[weekdayOfDate(date)]
  return openingHours[key] ?? []
}

export type Within12hDeadlineResult = {
  slot_key: string
  starts_at: Date
  ends_at: Date
  deadline_date: string
  promise_type: DeliverySlotPromiseType
}

/**
 * Computes the virtual "within 12 hours" delivery deadline for a branch
 * (P06 §1, FR-SLOT-001). Starts at `now + 12 h`; if that instant falls while
 * the branch is closed (outside `opening_hours` or on a closed override date),
 * advances to the next branch opening + `prep_minutes`.
 */
export function computeWithin12hDeadline(input: {
  stock_location_id: string
  now?: Date
  opening_hours?: Record<string, unknown> | null
  prep_minutes?: number | null
  timezone?: string | null
  closed_dates?: Iterable<string>
}): Within12hDeadlineResult | null {
  const now = input.now ?? new Date()
  const timezone = input.timezone || DEFAULT_SLOT_TIMEZONE
  const prepMinutes =
    typeof input.prep_minutes === "number" && input.prep_minutes >= 0
      ? input.prep_minutes
      : DEFAULT_PREP_MINUTES
  const openingHours = parseOpeningHours(input.opening_hours)
  const closedDates = new Set(input.closed_dates ?? [])

  const rawDeadline = new Date(now.getTime() + WITHIN_12H_HOURS * 60 * 60 * 1000)
  const rawDate = localDateInTimezone(rawDeadline, timezone)
  const rawMinutes = timeToMinutes(localTimeInTimezone(rawDeadline, timezone))

  const sameDayIntervals = intervalsForDate(rawDate, openingHours, closedDates)
  const insideOpenInterval = sameDayIntervals.some(
    (interval) =>
      rawMinutes >= timeToMinutes(interval.open) &&
      rawMinutes <= timeToMinutes(interval.close)
  )

  if (insideOpenInterval) {
    return {
      slot_key: buildWithin12hSlotKey(input.stock_location_id, rawDate),
      starts_at: now,
      ends_at: rawDeadline,
      deadline_date: rawDate,
      promise_type: DeliverySlotPromiseType.WITHIN_12H,
    }
  }

  // Otherwise advance to the next opening interval (later same day or up to 14 days ahead).
  const laterToday = sameDayIntervals.find(
    (interval) => timeToMinutes(interval.open) > rawMinutes
  )
  if (laterToday) {
    const nextOpenUtc = localDateTimeToUtc(rawDate, laterToday.open, timezone)
    const endsAt = new Date(nextOpenUtc.getTime() + prepMinutes * 60 * 1000)
    const deadlineDate = localDateInTimezone(endsAt, timezone)
    return {
      slot_key: buildWithin12hSlotKey(input.stock_location_id, deadlineDate),
      starts_at: now,
      ends_at: endsAt,
      deadline_date: deadlineDate,
      promise_type: DeliverySlotPromiseType.WITHIN_12H,
    }
  }

  for (let offset = 1; offset <= 14; offset += 1) {
    const candidateDate = addDaysToDateString(rawDate, offset)
    const intervals = intervalsForDate(candidateDate, openingHours, closedDates)
    if (intervals.length > 0) {
      const nextOpenUtc = localDateTimeToUtc(
        candidateDate,
        intervals[0].open,
        timezone
      )
      const endsAt = new Date(nextOpenUtc.getTime() + prepMinutes * 60 * 1000)
      const deadlineDate = localDateInTimezone(endsAt, timezone)
      return {
        slot_key: buildWithin12hSlotKey(input.stock_location_id, deadlineDate),
        starts_at: now,
        ends_at: endsAt,
        deadline_date: deadlineDate,
        promise_type: DeliverySlotPromiseType.WITHIN_12H,
      }
    }
  }

  return null
}

export type EvaluatedWithin12hOption = {
  key: string
  starts_at: Date
  ends_at: Date
  deadline_date: string
  promise_type: DeliverySlotPromiseType
  capacity: number
  booked: number
  active_holds: number
  remaining: number
  available: boolean
  reason?: "full"
}

export function evaluateWithin12hOption(input: {
  deadline: Within12hDeadlineResult
  capacity: number
  usage: { booked: number; active_holds: number }
}): EvaluatedWithin12hOption {
  const remaining = computeRemainingCapacity({
    capacity: input.capacity,
    booked: input.usage.booked,
    active_holds: input.usage.active_holds,
  })
  return {
    key: input.deadline.slot_key,
    starts_at: input.deadline.starts_at,
    ends_at: input.deadline.ends_at,
    deadline_date: input.deadline.deadline_date,
    promise_type: DeliverySlotPromiseType.WITHIN_12H,
    capacity: input.capacity,
    booked: input.usage.booked,
    active_holds: input.usage.active_holds,
    remaining,
    available: remaining > 0,
    ...(remaining <= 0 ? { reason: "full" as const } : {}),
  }
}
