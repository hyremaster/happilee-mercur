import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules } from "@mercurjs/types"
import { DeliverySlotPromiseType, DeliverySlotType, SlotWindowDefinition } from "@mercurjs/types"

import {
  DEFAULT_PREP_MINUTES,
  DEFAULT_SLOT_TIMEZONE,
  DeliverySlotModuleService,
  addDaysToDateString,
  buildSlotKey,
  computeWithin12hDeadline,
  localDateInTimezone,
  localDateTimeToUtc,
  resolveDayWindows,
} from "../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { LocationSlotDetail } from "./cart-slot-routing"

export type BranchDeliveryPromise = {
  location_id: string
  timezone: string
  promise_type: DeliverySlotPromiseType
  starts_at: string
  ends_at: string
  order_by: string
  earliest_slot: {
    key: string
    date: string
    start_time: string
    end_time: string
    starts_at: string
    ends_at: string
    order_by: string
    type: DeliverySlotType
  } | null
  within_12h: {
    key: string
    starts_at: string
    ends_at: string
    deadline_date: string
  } | null
}

type CacheEntry = {
  expiresAtMs: number
  value: BranchDeliveryPromise | null
}

const PROMISE_CACHE = new Map<string, CacheEntry>()
const MAX_CACHE_ENTRIES = 500
const LOOKAHEAD_DAYS = 7

/** Exposed for deterministic tests so tests can clear stale entries across mutations. */
export function clearDeliveryPromiseCache(): void {
  PROMISE_CACHE.clear()
}

function minuteBucketKey(locationId: string, now: Date): string {
  const minute = Math.floor(now.getTime() / 60_000)
  return `${locationId}:${minute}`
}

/**
 * Computes a capacity-free delivery promise for one branch (P06 §2, Q-P04,
 * FR-CAT-005, FR-SLOT-006). Cached per `(location_id, UTC minute)` so repeated
 * PDP requests avoid extra DB queries.
 */
export async function computeBranchDeliveryPromise(
  container: MedusaContainer,
  locationId: string,
  options?: { now?: Date; bypassCache?: boolean }
): Promise<{ promise: BranchDeliveryPromise | null; cache_hit: boolean }> {
  const now = options?.now ?? new Date()
  const cacheKey = minuteBucketKey(locationId, now)

  if (!options?.bypassCache) {
    const cached = PROMISE_CACHE.get(cacheKey)
    if (cached && cached.expiresAtMs > Date.now()) {
      return { promise: cached.value, cache_hit: true }
    }
  }

  const slotService = container.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const profileService = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const [detailRow] = await profileService.listStoreLocationDetails(
    { stock_location_id: locationId },
    { take: 1 }
  )
  const detail = (detailRow as unknown as LocationSlotDetail | undefined) ?? null
  const timezone = detail?.timezone || DEFAULT_SLOT_TIMEZONE
  const prepMinutes =
    typeof detail?.prep_minutes === "number" && detail.prep_minutes >= 0
      ? detail.prep_minutes
      : DEFAULT_PREP_MINUTES

  const startDate = localDateInTimezone(now, timezone)
  const dates = Array.from({ length: LOOKAHEAD_DAYS }, (_, i) =>
    addDaysToDateString(startDate, i)
  )

  const [templates, overrides] = await Promise.all([
    slotService.listSlotTemplates(
      { stock_location_id: locationId, is_active: true },
      { take: null }
    ),
    slotService.listSlotOverrides(
      { stock_location_id: locationId, date: dates },
      { take: null }
    ),
  ])

  const overrideByDate = new Map(overrides.map((o) => [o.date, o]))
  const prepReadyMs = now.getTime() + prepMinutes * 60 * 1000

  let earliestSlot: BranchDeliveryPromise["earliest_slot"] = null

  for (const date of dates) {
    const override = overrideByDate.get(date) ?? null
    const schedule = resolveDayWindows({
      date,
      templates: templates.map((t) => ({
        weekday: t.weekday,
        start_time: t.start_time,
        end_time: t.end_time,
        cutoff_minutes: t.cutoff_minutes,
        capacity: t.capacity,
        type: t.type as DeliverySlotType,
        is_active: t.is_active,
      })),
      override: override
        ? {
            date: override.date,
            is_closed: override.is_closed,
            capacity_override: override.capacity_override,
            windows: override.windows as
              | Record<string, unknown>
              | SlotWindowDefinition[]
              | null,
          }
        : null,
    })

    if (schedule.is_closed) {
      continue
    }

    for (const window of schedule.windows) {
      if (window.capacity <= 0) {
        continue
      }
      const startsAt = localDateTimeToUtc(date, window.start_time, timezone)
      const endsAt = localDateTimeToUtc(date, window.end_time, timezone)
      const cutoffAt = new Date(
        startsAt.getTime() - window.cutoff_minutes * 60 * 1000
      )
      const prepCutoffAt = new Date(startsAt.getTime() - prepMinutes * 60 * 1000)
      const orderBy =
        cutoffAt.getTime() <= prepCutoffAt.getTime() ? cutoffAt : prepCutoffAt

      if (now.getTime() < orderBy.getTime() && startsAt.getTime() >= prepReadyMs) {
        earliestSlot = {
          key: buildSlotKey(locationId, date, window.start_time),
          date,
          start_time: window.start_time,
          end_time: window.end_time,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
          order_by: orderBy.toISOString(),
          type: window.type,
        }
        break
      }
    }
    if (earliestSlot) {
      break
    }
  }

  let within12h: BranchDeliveryPromise["within_12h"] = null
  if (typeof detail?.within12h_capacity === "number" && detail.within12h_capacity > 0) {
    const closedDates = overrides.filter((o) => o.is_closed).map((o) => o.date)
    const deadline = computeWithin12hDeadline({
      stock_location_id: locationId,
      now,
      opening_hours: detail.opening_hours ?? null,
      prep_minutes: prepMinutes,
      timezone,
      closed_dates: closedDates,
    })
    if (deadline) {
      within12h = {
        key: deadline.slot_key,
        starts_at: deadline.starts_at.toISOString(),
        ends_at: deadline.ends_at.toISOString(),
        deadline_date: deadline.deadline_date,
      }
    }
  }

  let promise: BranchDeliveryPromise | null = null
  if (earliestSlot || within12h) {
    const slotEndMs = earliestSlot
      ? new Date(earliestSlot.ends_at).getTime()
      : Infinity
    const w12EndMs = within12h
      ? new Date(within12h.ends_at).getTime()
      : Infinity

    if (earliestSlot && slotEndMs <= w12EndMs) {
      promise = {
        location_id: locationId,
        timezone,
        promise_type: DeliverySlotPromiseType.SLOT,
        starts_at: earliestSlot.starts_at,
        ends_at: earliestSlot.ends_at,
        order_by: earliestSlot.order_by,
        earliest_slot: earliestSlot,
        within_12h: within12h,
      }
    } else if (within12h) {
      promise = {
        location_id: locationId,
        timezone,
        promise_type: DeliverySlotPromiseType.WITHIN_12H,
        starts_at: within12h.starts_at,
        ends_at: within12h.ends_at,
        order_by: now.toISOString(),
        earliest_slot: earliestSlot,
        within_12h: within12h,
      }
    }
  }

  if (PROMISE_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = PROMISE_CACHE.keys().next().value
    if (firstKey) {
      PROMISE_CACHE.delete(firstKey)
    }
  }
  PROMISE_CACHE.set(cacheKey, {
    expiresAtMs: Date.now() + 60_000,
    value: promise,
  })

  return { promise, cache_hit: false }
}
