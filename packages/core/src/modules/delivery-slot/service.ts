import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import {
  DeliverySlotBookingStatus,
  DeliverySlotType,
  EvaluatedDeliverySlot,
  SlotWindowDefinition,
} from "@mercurjs/types"

import {
  DeliveryChargeRule,
  SlotBooking,
  SlotHold,
  SlotOverride,
  SlotTemplate,
} from "./models"
import {
  DEFAULT_SLOT_TIMEZONE,
  SlotUsageCounts,
  buildSlotKey,
  evaluateSlotWindow,
  parseDistanceTiers,
  parseSlotKey,
  parseSlotTypeSurcharge,
  resolveDayWindows,
  weekdayOfDate,
} from "./utils"

export type ResolveDaySlotsInput = {
  stock_location_id: string
  date: string
  now?: Date
  exclude_cart_id?: string
  timezone?: string
}

export type ResolveSingleSlotInput = {
  slot_key: string
  now?: Date
  exclude_cart_id?: string
  timezone?: string
}

export type ResolvedDaySlotsResult = {
  date: string
  is_closed: boolean
  slots: EvaluatedDeliverySlot[]
}

/**
 * Manages delivery slot templates, per-date overrides, active checkout holds,
 * and confirmed order bookings (P06 §1, D-027).
 *
 * Capacity reads live on the service; mutations (holds, bookings, releases,
 * config writes) run through workflows in `workflows/delivery-slot/` with
 * `acquireLockStep({ key: "slot:" + slot_key })` and compensation.
 */
class DeliverySlotModuleService extends MedusaService({
  SlotTemplate,
  SlotOverride,
  SlotHold,
  SlotBooking,
  DeliveryChargeRule,
}) {
  /**
   * Counts active holds (`expires_at > now`) and booked orders (`status = booked`)
   * for one `slot_key`. Optionally excludes `excludeCartId` so a cart refreshing
   * or converting its own hold does not count against itself.
   */
  async getSlotUsage(
    slotKey: string,
    options?: { now?: Date; exclude_cart_id?: string }
  ): Promise<SlotUsageCounts> {
    const map = await this.getSlotUsageBatch([slotKey], options)
    return map.get(slotKey) ?? { booked: 0, active_holds: 0 }
  }

  /**
   * Batch usage lookup for multiple `slot_key`s without N+1 queries.
   */
  async getSlotUsageBatch(
    slotKeys: string[],
    options?: { now?: Date; exclude_cart_id?: string }
  ): Promise<Map<string, SlotUsageCounts>> {
    const result = new Map<string, SlotUsageCounts>()
    const uniqueKeys = [...new Set(slotKeys)]
    for (const key of uniqueKeys) {
      result.set(key, { booked: 0, active_holds: 0 })
    }
    if (!uniqueKeys.length) {
      return result
    }

    const now = options?.now ?? new Date()
    const excludeCartId = options?.exclude_cart_id

    const [bookings, holds] = await Promise.all([
      this.listSlotBookings(
        {
          slot_key: uniqueKeys,
          status: DeliverySlotBookingStatus.BOOKED,
        },
        {
          select: ["id", "slot_key"],
          take: null,
        }
      ),
      this.listSlotHolds(
        {
          slot_key: uniqueKeys,
          expires_at: { $gt: now },
        },
        {
          select: ["id", "slot_key", "cart_id", "expires_at"],
          take: null,
        }
      ),
    ])

    for (const booking of bookings) {
      const entry = result.get(booking.slot_key)
      if (entry) {
        entry.booked += 1
      }
    }

    for (const hold of holds) {
      if (excludeCartId && hold.cart_id === excludeCartId) {
        continue
      }
      const entry = result.get(hold.slot_key)
      if (entry) {
        entry.active_holds += 1
      }
    }

    return result
  }

  /**
   * Evaluates every effective slot window for one branch on one local date,
   * combining templates, per-date overrides, bookings, active holds, and cut-off.
   */
  async resolveDaySlots(
    input: ResolveDaySlotsInput
  ): Promise<ResolvedDaySlotsResult> {
    const now = input.now ?? new Date()
    const timezone = input.timezone ?? DEFAULT_SLOT_TIMEZONE
    const weekday = weekdayOfDate(input.date)

    const [templates, overrides] = await Promise.all([
      this.listSlotTemplates(
        {
          stock_location_id: input.stock_location_id,
          weekday,
          is_active: true,
        },
        { take: null }
      ),
      this.listSlotOverrides(
        {
          stock_location_id: input.stock_location_id,
          date: input.date,
        },
        { take: 1 }
      ),
    ])

    const override = overrides[0] ?? null
    const schedule = resolveDayWindows({
      date: input.date,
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

    if (schedule.is_closed || !schedule.windows.length) {
      return { date: input.date, is_closed: schedule.is_closed, slots: [] }
    }

    const keys = schedule.windows.map((w) =>
      buildSlotKey(input.stock_location_id, input.date, w.start_time)
    )
    const usageByKey = await this.getSlotUsageBatch(keys, {
      now,
      exclude_cart_id: input.exclude_cart_id,
    })

    const slots = schedule.windows.map((window) => {
      const key = buildSlotKey(
        input.stock_location_id,
        input.date,
        window.start_time
      )
      return evaluateSlotWindow({
        stock_location_id: input.stock_location_id,
        date: input.date,
        window,
        usage: usageByKey.get(key) ?? { booked: 0, active_holds: 0 },
        now,
        timezone,
      })
    })

    return { date: input.date, is_closed: false, slots }
  }

  /**
   * Resolves a single scheduled `slot_key` (`{location}:{date}:{HH:mm}`).
   * Returns `null` if the date is closed or no window matches `start_time`.
   */
  async resolveSingleSlot(
    input: ResolveSingleSlotInput
  ): Promise<{ is_closed: boolean; slot: EvaluatedDeliverySlot | null }> {
    const parsed = parseSlotKey(input.slot_key)
    if (parsed.is_within_12h) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "resolveSingleSlot does not handle within_12h virtual slot keys."
      )
    }

    const day = await this.resolveDaySlots({
      stock_location_id: parsed.stock_location_id,
      date: parsed.date,
      now: input.now,
      exclude_cart_id: input.exclude_cart_id,
      timezone: input.timezone,
    })

    if (day.is_closed) {
      return { is_closed: true, slot: null }
    }
    const slot = day.slots.find((s) => s.slot_key === input.slot_key) ?? null
    return { is_closed: false, slot }
  }

  /** Finds a cart's current hold row (if any), even if expired. */
  async getHoldByCartId(cartId: string) {
    const rows = await this.listSlotHolds({ cart_id: cartId }, { take: 1 })
    return rows[0] ?? null
  }

  /** Finds an order's booking row (if any). */
  async getBookingByOrderId(orderId: string) {
    const rows = await this.listSlotBookings({ order_id: orderId }, { take: 1 })
    return rows[0] ?? null
  }

  /** Lists expired holds (`expires_at <= before`) for cleanup workflows. */
  async listExpiredHolds(before = new Date()) {
    return this.listSlotHolds(
      { expires_at: { $lte: before } },
      { select: ["id", "slot_key", "cart_id", "expires_at"], take: null }
    )
  }

  /** Returns the seller's delivery charge rule normalized into DTO form, or null. */
  async getDeliveryChargeRuleBySellerId(sellerId: string) {
    const rows = await this.listDeliveryChargeRules(
      { seller_id: sellerId },
      { take: 1 }
    )
    const row = rows[0]
    if (!row) {
      return null
    }
    return {
      id: row.id,
      seller_id: row.seller_id,
      base_amount: row.base_amount,
      distance_tiers: parseDistanceTiers(
        row.distance_tiers as Record<string, unknown> | null
      ),
      free_above_subtotal: row.free_above_subtotal,
      slot_type_surcharge: parseSlotTypeSurcharge(
        row.slot_type_surcharge as Record<string, unknown> | null
      ),
      is_active: row.is_active,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }
  }
}

export default DeliverySlotModuleService
