import { format, isToday, isTomorrow } from "date-fns"

/** A booked delivery slot as the vendor orders API returns it. */
export type OrderDeliverySlot = {
  slot_key: string
  starts_at: string
  ends_at: string
  promise_type: string
  status: string
}

const formatCompactHour = (d: Date, includePeriod: boolean): string => {
  const hasMinutes = d.getMinutes() !== 0
  const pattern = hasMinutes
    ? includePeriod
      ? "h:mm a"
      : "h:mm"
    : includePeriod
      ? "h a"
      : "h"
  return format(d, pattern)
}

export const formatDeliverySlotBadge = (
  slot: OrderDeliverySlot
): { short: string; full: string } => {
  if (slot.promise_type === "within_12h") {
    return { short: "Within 12h", full: "Delivery within 12 hours" }
  }
  const start = new Date(slot.starts_at)
  const end = new Date(slot.ends_at)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { short: "Scheduled", full: "Scheduled delivery slot" }
  }
  const dayLabel = isToday(start)
    ? "Today"
    : isTomorrow(start)
      ? "Tomorrow"
      : format(start, "MMM d")
  const samePeriod = format(start, "a") === format(end, "a")
  const range = `${formatCompactHour(start, !samePeriod)}–${formatCompactHour(end, true)}`
  const full = `${format(start, "MMM d, yyyy")} · ${format(start, "h:mm a")}–${format(end, "h:mm a")}`
  return { short: `${dayLabel}, ${range}`, full }
}
