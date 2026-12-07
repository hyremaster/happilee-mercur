import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  DeliverySlotModuleService,
  localDateInTimezone,
  parseOverrideWindows,
} from "../../../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import {
  LocationSlotDetail,
  resolveWithin12hForLocation,
} from "../../../../../workflows/delivery-slot"
import { validateSellerStockLocation } from "../../../stock-locations/helpers"

/**
 * GET /vendor/delivery-slots/locations/:location_id
 *
 * Returns templates, date overrides, branch schedule settings, and today's
 * live slot capacity (booked / active holds / remaining) for one branch.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const locationId = req.params.location_id
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const slotService = req.scope.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const profileService = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const [detailRow] = await profileService.listStoreLocationDetails(
    { stock_location_id: locationId },
    { take: 1 }
  )
  const detail = (detailRow as unknown as LocationSlotDetail | undefined) ?? null
  const timezone = detail?.timezone || DEFAULT_SLOT_TIMEZONE
  const now = new Date()
  const today = localDateInTimezone(now, timezone)

  const [templates, overrides, todaySlots, within12h] = await Promise.all([
    slotService.listSlotTemplates(
      { stock_location_id: locationId },
      { order: { weekday: "ASC", start_time: "ASC" }, take: null }
    ),
    slotService.listSlotOverrides(
      { stock_location_id: locationId },
      { order: { date: "ASC" }, take: null }
    ),
    slotService.resolveDaySlots({
      stock_location_id: locationId,
      date: today,
      now,
      timezone,
    }),
    resolveWithin12hForLocation(req.scope, locationId, detail, { now }),
  ])

  res.json({
    stock_location_id: locationId,
    timezone,
    prep_minutes: detail?.prep_minutes ?? 45,
    within12h_capacity: detail?.within12h_capacity ?? null,
    opening_hours: detail?.opening_hours ?? null,
    templates,
    overrides: overrides.map((o) => ({
      ...o,
      windows: parseOverrideWindows(o.windows as Record<string, unknown> | null),
    })),
    today_capacity: {
      date: today,
      is_closed: todaySlots.is_closed,
      slots: todaySlots.slots.map((s) => ({
        key: s.slot_key,
        start_time: s.start_time,
        end_time: s.end_time,
        type: s.type,
        capacity: s.capacity,
        booked: s.booked,
        active_holds: s.active_holds,
        remaining: s.remaining,
        available: s.available,
        ...(s.reason ? { reason: s.reason } : {}),
      })),
      within_12h: within12h
        ? {
            key: within12h.key,
            deadline_date: within12h.deadline_date,
            ends_at: within12h.ends_at,
            capacity: within12h.capacity,
            booked: within12h.booked,
            active_holds: within12h.active_holds,
            remaining: within12h.remaining,
          }
        : null,
    },
  })
}
