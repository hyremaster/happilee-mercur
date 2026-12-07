import { MedusaError } from "@medusajs/framework/utils"
import {
  DeliverySlotType,
  EvaluatedDeliverySlot,
  SlotWindowDefinition,
} from "@mercurjs/types"

import {
  buildSlotKey,
  isValidDateString,
  isValidTimeString,
  timeToMinutes,
} from "./slot-key"

/** Default hold expiry from D-027; refreshed on payment initiation (P6-03). */
export const DEFAULT_SLOT_HOLD_TTL_MINUTES = 15

/** Default branch timezone when a location has none configured (NFR-13). */
export const DEFAULT_SLOT_TIMEZONE = "Asia/Kolkata"

export type SlotTemplateLike = {
  weekday: number
  start_time: string
  end_time: string
  cutoff_minutes: number
  capacity: number
  type: DeliverySlotType
  is_active: boolean
}

export type SlotOverrideLike = {
  date: string
  is_closed: boolean
  capacity_override: number | null
  windows: Record<string, unknown> | SlotWindowDefinition[] | null
}

export type SlotUsageCounts = {
  booked: number
  active_holds: number
}

export type ResolvedDaySchedule = {
  date: string
  weekday: number
  is_closed: boolean
  windows: SlotWindowDefinition[]
}

/**
 * Pure capacity formula from P06 §1 / D-027:
 * `remaining = max(0, capacity - bookings(booked) - holds(active))`.
 */
export function computeRemainingCapacity(input: {
  capacity: number
  booked: number
  active_holds: number
}): number {
  return Math.max(0, input.capacity - input.booked - input.active_holds)
}

/** Calendar weekday (0 = Sunday .. 6 = Saturday) independent of server TZ. */
export function weekdayOfDate(date: string): number {
  if (!isValidDateString(date)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid date "${date}"; expected YYYY-MM-DD.`
    )
  }
  const [year, month, day] = date.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

/** Formats `instant` as a local `YYYY-MM-DD` date string in `timezone`. */
export function localDateInTimezone(
  instant: Date,
  timezone = DEFAULT_SLOT_TIMEZONE
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant)

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "00"

  return `${read("year")}-${read("month")}-${read("day")}`
}

/** Formats `instant` as local `HH:mm` (00:00..23:59) in `timezone`. */
export function localTimeInTimezone(
  instant: Date,
  timezone = DEFAULT_SLOT_TIMEZONE
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant)

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "00"

  return `${read("hour")}:${read("minute")}`
}

/** Shifts a `YYYY-MM-DD` date string by `deltaDays` calendar days. */
export function addDaysToDateString(date: string, deltaDays: number): string {
  if (!isValidDateString(date)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid date "${date}"; expected YYYY-MM-DD.`
    )
  }
  const [year, month, day] = date.split("-").map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays))
  const y = String(shifted.getUTCFullYear()).padStart(4, "0")
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0")
  const d = String(shifted.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function getWallClockUtcMs(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant)

  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0)

  return Date.UTC(
    read("year"),
    read("month") - 1,
    read("day"),
    read("hour"),
    read("minute"),
    read("second"),
    0
  )
}

/**
 * Converts a local branch `(YYYY-MM-DD, HH:mm)` wall-clock time in `timezone`
 * to a UTC `Date`. Supports `"24:00"` for an end-of-day window boundary.
 */
export function localDateTimeToUtc(
  date: string,
  time: string,
  timezone = DEFAULT_SLOT_TIMEZONE
): Date {
  if (!isValidDateString(date)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid date "${date}"; expected YYYY-MM-DD.`
    )
  }
  if (!isValidTimeString(time, true)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid time "${time}"; expected HH:mm.`
    )
  }

  const [year, month, day] = date.split("-").map(Number)
  const [hour, minute] = time.split(":").map(Number)
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0)

  const firstOffset = getWallClockUtcMs(new Date(targetWallMs), timezone) - targetWallMs
  let utcMs = targetWallMs - firstOffset

  // Second pass handles DST boundaries where offset differs before/after the shift.
  const secondWallMs = getWallClockUtcMs(new Date(utcMs), timezone)
  if (secondWallMs !== targetWallMs) {
    utcMs -= secondWallMs - targetWallMs
  }
  return new Date(utcMs)
}

/** Validates one slot window definition (times, non-negative capacity/cut-off). */
export function validateSlotWindow(window: SlotWindowDefinition): void {
  if (!isValidTimeString(window.start_time)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid start_time "${window.start_time}"; expected HH:mm.`
    )
  }
  if (!isValidTimeString(window.end_time, true)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid end_time "${window.end_time}"; expected HH:mm.`
    )
  }
  if (timeToMinutes(window.end_time) <= timeToMinutes(window.start_time)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Slot end_time (${window.end_time}) must be after start_time (${window.start_time}).`
    )
  }
  if (!Number.isInteger(window.capacity) || window.capacity < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Slot capacity must be a non-negative integer."
    )
  }
  if (!Number.isInteger(window.cutoff_minutes) || window.cutoff_minutes < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Slot cutoff_minutes must be a non-negative integer."
    )
  }
  if (
    window.type !== DeliverySlotType.STANDARD &&
    window.type !== DeliverySlotType.EXPRESS
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid slot type "${String(window.type)}".`
    )
  }
}

function isWindowDefinition(value: unknown): value is SlotWindowDefinition {
  if (!value || typeof value !== "object") {
    return false
  }
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.start_time === "string" &&
    typeof candidate.end_time === "string" &&
    typeof candidate.cutoff_minutes === "number" &&
    typeof candidate.capacity === "number" &&
    (candidate.type === DeliverySlotType.STANDARD ||
      candidate.type === DeliverySlotType.EXPRESS)
  )
}

/**
 * Reads `SlotOverride.windows` whether stored as `{ items: [...] }` (preferred
 * for Medusa `model.json()`) or a raw array.
 */
export function parseOverrideWindows(
  raw: Record<string, unknown> | SlotWindowDefinition[] | null | undefined
): SlotWindowDefinition[] | null {
  if (raw === null || raw === undefined) {
    return null
  }
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { items?: unknown }).items)
      ? ((raw as { items: unknown[] }).items)
      : null

  if (!list) {
    return null
  }
  return list.filter(isWindowDefinition).map((w) => ({
    start_time: w.start_time,
    end_time: w.end_time,
    cutoff_minutes: w.cutoff_minutes,
    capacity: w.capacity,
    type: w.type,
  }))
}

export function encodeOverrideWindows(
  windows: SlotWindowDefinition[] | null | undefined
): Record<string, unknown> | null {
  if (windows === null || windows === undefined) {
    return null
  }
  return { items: windows }
}

const byStartTime = (a: SlotWindowDefinition, b: SlotWindowDefinition) =>
  timeToMinutes(a.start_time) - timeToMinutes(b.start_time)

/**
 * Resolves the effective windows for one location on one local date from its
 * recurring weekday templates and optional date override.
 */
export function resolveDayWindows(input: {
  date: string
  templates: SlotTemplateLike[]
  override?: SlotOverrideLike | null
}): ResolvedDaySchedule {
  const weekday = weekdayOfDate(input.date)
  const override = input.override ?? null

  if (override?.is_closed) {
    return { date: input.date, weekday, is_closed: true, windows: [] }
  }

  const overrideWindows = parseOverrideWindows(override?.windows)
  if (overrideWindows !== null) {
    return {
      date: input.date,
      weekday,
      is_closed: false,
      windows: [...overrideWindows].sort(byStartTime),
    }
  }

  const capacityOverride =
    override?.capacity_override !== null &&
    override?.capacity_override !== undefined
      ? override.capacity_override
      : null

  const windows: SlotWindowDefinition[] = input.templates
    .filter((t) => t.is_active && t.weekday === weekday)
    .map((t) => ({
      start_time: t.start_time,
      end_time: t.end_time,
      cutoff_minutes: t.cutoff_minutes,
      capacity: capacityOverride !== null ? capacityOverride : t.capacity,
      type: t.type,
    }))
    .sort(byStartTime)

  return { date: input.date, weekday, is_closed: false, windows }
}

/**
 * Evaluates a single resolved window against current bookings, active holds,
 * and cut-off time.
 */
export function evaluateSlotWindow(input: {
  stock_location_id: string
  date: string
  window: SlotWindowDefinition
  usage: SlotUsageCounts
  now?: Date
  timezone?: string
}): EvaluatedDeliverySlot {
  const now = input.now ?? new Date()
  const timezone = input.timezone ?? DEFAULT_SLOT_TIMEZONE
  const slot_key = buildSlotKey(
    input.stock_location_id,
    input.date,
    input.window.start_time
  )
  const starts_at = localDateTimeToUtc(
    input.date,
    input.window.start_time,
    timezone
  )
  const ends_at = localDateTimeToUtc(
    input.date,
    input.window.end_time,
    timezone
  )
  const cutoff_at = new Date(
    starts_at.getTime() - input.window.cutoff_minutes * 60 * 1000
  )
  const remaining = computeRemainingCapacity({
    capacity: input.window.capacity,
    booked: input.usage.booked,
    active_holds: input.usage.active_holds,
  })

  if (now.getTime() >= cutoff_at.getTime()) {
    return {
      slot_key,
      stock_location_id: input.stock_location_id,
      date: input.date,
      start_time: input.window.start_time,
      end_time: input.window.end_time,
      type: input.window.type,
      capacity: input.window.capacity,
      booked: input.usage.booked,
      active_holds: input.usage.active_holds,
      remaining,
      starts_at,
      ends_at,
      cutoff_at,
      available: false,
      reason: "past_cutoff",
    }
  }

  if (remaining <= 0) {
    return {
      slot_key,
      stock_location_id: input.stock_location_id,
      date: input.date,
      start_time: input.window.start_time,
      end_time: input.window.end_time,
      type: input.window.type,
      capacity: input.window.capacity,
      booked: input.usage.booked,
      active_holds: input.usage.active_holds,
      remaining: 0,
      starts_at,
      ends_at,
      cutoff_at,
      available: false,
      reason: "full",
    }
  }

  return {
    slot_key,
    stock_location_id: input.stock_location_id,
    date: input.date,
    start_time: input.window.start_time,
    end_time: input.window.end_time,
    type: input.window.type,
    capacity: input.window.capacity,
    booked: input.usage.booked,
    active_holds: input.usage.active_holds,
    remaining,
    starts_at,
    ends_at,
    cutoff_at,
    available: true,
  }
}
