import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  DeliverySlotModuleService,
  addDaysToDateString,
  localDateInTimezone,
} from "../../../../../modules/delivery-slot"
import {
  resolveCartDeliveryContext,
  resolveWithin12hForLocation,
} from "../../../../../workflows/delivery-slot"

const DEFAULT_DAYS = 7
const MAX_DAYS = 14

/**
 * GET /store/carts/:id/delivery-slots?days=7
 *
 * Returns the next N local days of delivery slots for the branch routed to
 * this cart (FR-SLOT-001/002/003, FR-CHK-003/004), along with the cart's
 * currently held slot if still active.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cartId = req.params.id
  const rawDays = req.query.days
  const parsedDays =
    rawDays === undefined ? DEFAULT_DAYS : Number(rawDays)
  if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > MAX_DAYS) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `days must be an integer between 1 and ${MAX_DAYS}.`
    )
  }

  const ctx = await resolveCartDeliveryContext(req.scope, cartId)
  if (!ctx.deliverable) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, ctx.reason)
  }
  if (!ctx.location_id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "No fulfilling branch could be resolved for this cart."
    )
  }

  const timezone = ctx.location_detail?.timezone || DEFAULT_SLOT_TIMEZONE
  const now = new Date()
  const startDate = localDateInTimezone(now, timezone)
  const slotService = req.scope.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )

  const dates = Array.from({ length: parsedDays }, (_, i) =>
    addDaysToDateString(startDate, i)
  )
  const [dayResults, existingHold, within12h] = await Promise.all([
    Promise.all(
      dates.map((date) =>
        slotService.resolveDaySlots({
          stock_location_id: ctx.location_id as string,
          date,
          now,
          exclude_cart_id: cartId,
          timezone,
        })
      )
    ),
    slotService.getHoldByCartId(cartId),
    resolveWithin12hForLocation(
      req.scope,
      ctx.location_id,
      ctx.location_detail,
      { now, exclude_cart_id: cartId }
    ),
  ])

  const activeHold =
    existingHold && new Date(existingHold.expires_at).getTime() > now.getTime()
      ? {
          id: existingHold.id,
          key: existingHold.slot_key,
          stock_location_id: existingHold.stock_location_id,
          starts_at: existingHold.starts_at,
          ends_at: existingHold.ends_at,
          promise_type: existingHold.promise_type,
          expires_at: existingHold.expires_at,
        }
      : null

  res.json({
    location_id: ctx.location_id,
    timezone,
    current_hold: activeHold,
    within_12h: within12h
      ? {
          key: within12h.key,
          starts_at: within12h.starts_at,
          ends_at: within12h.ends_at,
          deadline_date: within12h.deadline_date,
          promise_type: within12h.promise_type,
          capacity: within12h.capacity,
          remaining: within12h.remaining,
          available: within12h.available,
          ...(within12h.reason ? { reason: within12h.reason } : {}),
        }
      : null,
    days: dayResults.map((day) => ({
      date: day.date,
      is_closed: day.is_closed,
      slots: day.slots.map((slot) => ({
        key: slot.slot_key,
        start_time: slot.start_time,
        end_time: slot.end_time,
        start: slot.starts_at,
        end: slot.ends_at,
        cutoff_at: slot.cutoff_at,
        type: slot.type,
        capacity: slot.capacity,
        remaining: slot.remaining,
        available: slot.available,
        ...(slot.reason ? { reason: slot.reason } : {}),
      })),
    })),
  })
}
