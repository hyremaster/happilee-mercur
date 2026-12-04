import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  DeliverySlotModuleService,
  EvaluatedWithin12hOption,
  addDaysToDateString,
  computeWithin12hDeadline,
  evaluateWithin12hOption,
  localDateInTimezone,
} from "../../../modules/delivery-slot"
import { LocationSlotDetail } from "./cart-slot-routing"

/**
 * Evaluates the virtual "within 12 hours" delivery option for one branch using
 * its `StoreLocationDetail` settings (`within12h_capacity`, `opening_hours`,
 * `prep_minutes`, `timezone`) and closed date overrides (P06 §1, FR-SLOT-001).
 * Returns `null` when `within12h_capacity` is unset or ≤ 0.
 */
export async function resolveWithin12hForLocation(
  container: MedusaContainer,
  locationId: string,
  detail: LocationSlotDetail | null,
  options?: { now?: Date; exclude_cart_id?: string }
): Promise<EvaluatedWithin12hOption | null> {
  const capacity = detail?.within12h_capacity
  if (typeof capacity !== "number" || capacity <= 0) {
    return null
  }

  const now = options?.now ?? new Date()
  const timezone = detail?.timezone || DEFAULT_SLOT_TIMEZONE
  const startDate = localDateInTimezone(now, timezone)
  const dateRange = Array.from({ length: 16 }, (_, i) =>
    addDaysToDateString(startDate, i)
  )

  const slotService = container.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const overrides = await slotService.listSlotOverrides(
    {
      stock_location_id: locationId,
      date: dateRange,
      is_closed: true,
    },
    { select: ["date"], take: null }
  )

  const deadline = computeWithin12hDeadline({
    stock_location_id: locationId,
    now,
    opening_hours: detail?.opening_hours ?? null,
    prep_minutes: detail?.prep_minutes ?? null,
    timezone,
    closed_dates: overrides.map((o) => o.date),
  })
  if (!deadline) {
    return null
  }

  const usage = await slotService.getSlotUsage(deadline.slot_key, {
    now,
    exclude_cart_id: options?.exclude_cart_id,
  })

  return evaluateWithin12hOption({
    deadline,
    capacity,
    usage,
  })
}
