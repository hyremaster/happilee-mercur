import { MedusaError } from "@medusajs/framework/utils"

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_RE = /^(\d{2}):(\d{2})$/
const SLOT_KEY_RE = /^([^:]+):(\d{4}-\d{2}-\d{2}):(\d{2}:\d{2}|within_12h)$/

export const WITHIN_12H_SEGMENT = "within_12h"

export type ParsedSlotKey =
  | {
      stock_location_id: string
      date: string
      start_time: string
      is_within_12h: false
    }
  | {
      stock_location_id: string
      date: string
      start_time: null
      is_within_12h: true
    }

export function isValidDateString(value: string): boolean {
  const match = DATE_RE.exec(value)
  if (!match) {
    return false
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  const probe = new Date(Date.UTC(year, month - 1, day))
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  )
}

export function isValidTimeString(value: string, allowMidnightEnd = false): boolean {
  const match = TIME_RE.exec(value)
  if (!match) {
    return false
  }
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (allowMidnightEnd && hour === 24 && minute === 0) {
    return true
  }
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
}

export function timeToMinutes(value: string): number {
  const match = TIME_RE.exec(value)
  if (!match) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid slot time "${value}"; expected HH:mm.`
    )
  }
  return Number(match[1]) * 60 + Number(match[2])
}

export function buildSlotKey(
  stockLocationId: string,
  date: string,
  startTime: string
): string {
  if (!stockLocationId || stockLocationId.includes(":")) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid stock_location_id for slot key."
    )
  }
  if (!isValidDateString(date)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid slot date "${date}"; expected YYYY-MM-DD.`
    )
  }
  if (!isValidTimeString(startTime)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid slot start time "${startTime}"; expected HH:mm.`
    )
  }
  return `${stockLocationId}:${date}:${startTime}`
}

export function buildWithin12hSlotKey(
  stockLocationId: string,
  date: string
): string {
  if (!stockLocationId || stockLocationId.includes(":")) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid stock_location_id for slot key."
    )
  }
  if (!isValidDateString(date)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid slot date "${date}"; expected YYYY-MM-DD.`
    )
  }
  return `${stockLocationId}:${date}:${WITHIN_12H_SEGMENT}`
}

export function parseSlotKey(slotKey: string): ParsedSlotKey {
  const match = SLOT_KEY_RE.exec(slotKey)
  if (!match) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid slot_key "${slotKey}".`
    )
  }
  const [, stock_location_id, date, segment] = match
  if (!isValidDateString(date)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid date in slot_key "${slotKey}".`
    )
  }
  if (segment === WITHIN_12H_SEGMENT) {
    return {
      stock_location_id,
      date,
      start_time: null,
      is_within_12h: true,
    }
  }
  if (!isValidTimeString(segment)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid start time in slot_key "${slotKey}".`
    )
  }
  return {
    stock_location_id,
    date,
    start_time: segment,
    is_within_12h: false,
  }
}

/** Locking key shared by hold and booking workflows (P06 §1). */
export const slotLockKey = (slotKey: string): string => `slot:${slotKey}`
