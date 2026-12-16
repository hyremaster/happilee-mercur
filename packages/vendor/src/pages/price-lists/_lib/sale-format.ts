import type { SaleRule } from "@mercurjs/types"

/** "in 15 days", "2 days ago": a rough distance from now, for list rows. */
export function relativeTime(iso: string, now: Date, locale = "en"): string {
  const diffMs = new Date(iso).getTime() - now.getTime()
  const abs = Math.abs(diffMs)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
  const minutes = Math.round(diffMs / 60_000)
  if (abs < 60 * 60_000) return rtf.format(minutes, "minute")
  const hours = Math.round(diffMs / 3_600_000)
  if (abs < 24 * 3_600_000) return rtf.format(hours, "hour")
  return rtf.format(Math.round(diffMs / 86_400_000), "day")
}

/** A short date such as "31 Dec", with the year only when it isn't this year. */
export function shortDate(iso: string, now: Date, locale = "en-IN"): string {
  const d = new Date(iso)
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  }).format(d)
}

/** Value with its unit for a discount rule: 15, ₹50 or ₹199. */
export function discountValueText(rule: SaleRule, money: (n: number) => string): string {
  return rule.discount_type === "percent" ? String(rule.discount_value) : money(rule.discount_value)
}

/** Start and end for a date preset, as ISO strings (end of the last day). */
export function presetDates(preset: "now" | "weekend" | "week" | "month", now: Date): { starts_at: string | null; ends_at: string | null } {
  const endOfDay = (d: Date) => {
    const e = new Date(d)
    e.setHours(23, 59, 59, 0)
    return e.toISOString()
  }
  const startOfDay = (d: Date) => {
    const s = new Date(d)
    s.setHours(0, 0, 0, 0)
    return s.toISOString()
  }
  switch (preset) {
    case "weekend": {
      const sat = new Date(now)
      const day = now.getDay()
      const toSat = day === 6 ? 0 : day === 0 ? -1 : 6 - day
      sat.setDate(now.getDate() + toSat)
      const sun = new Date(sat)
      sun.setDate(sat.getDate() + 1)
      return { starts_at: toSat <= 0 ? null : startOfDay(sat), ends_at: endOfDay(sun) }
    }
    case "week": {
      const end = new Date(now)
      end.setDate(now.getDate() + 6)
      return { starts_at: null, ends_at: endOfDay(end) }
    }
    case "month":
      return { starts_at: null, ends_at: endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
    default:
      return { starts_at: null, ends_at: null }
  }
}

/** A value for <input type="datetime-local"> from an ISO string, in local time. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromLocalInput(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
