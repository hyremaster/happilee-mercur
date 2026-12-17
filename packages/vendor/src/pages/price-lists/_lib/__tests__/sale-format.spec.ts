import { describe, expect, test } from "bun:test"

import { discountValueText, fromLocalInput, presetDates, relativeTime, shortDate, toLocalInput } from "../sale-format"

const NOW = new Date(2026, 11, 16, 10, 0, 0) // Wed 16 Dec 2026, local time

describe("sale formatting", () => {
  test("relative times and dates", () => {
    expect(relativeTime(new Date(2026, 11, 31, 10).toISOString(), NOW)).toBe("in 15 days")
    expect(relativeTime(new Date(2026, 11, 16, 8).toISOString(), NOW)).toBe("2 hours ago")
    expect(shortDate(new Date(2026, 11, 31).toISOString(), NOW)).toBe("31 Dec")
    expect(shortDate(new Date(2027, 0, 2).toISOString(), NOW)).toBe("2 Jan 2027")
  })

  test("discount values", () => {
    const money = (n: number) => `₹${n}`
    expect(discountValueText({ discount_type: "percent", discount_value: 15, round_down: true, include_unchanged: false }, money)).toBe("15")
    expect(discountValueText({ discount_type: "amount_off", discount_value: 50, round_down: true, include_unchanged: false }, money)).toBe("₹50")
  })

  test("date presets end on the last day", () => {
    const weekend = presetDates("weekend", NOW)
    expect(new Date(weekend.starts_at as string).getDay()).toBe(6)
    expect(new Date(weekend.ends_at as string).getDay()).toBe(0)
    expect(new Date(presetDates("month", NOW).ends_at as string).getDate()).toBe(31)
    expect(new Date(presetDates("week", NOW).ends_at as string).getDate()).toBe(22)
    expect(presetDates("now", NOW)).toEqual({ starts_at: null, ends_at: null })
  })

  test("local date inputs round-trip", () => {
    const iso = new Date(2026, 11, 20, 9, 30).toISOString()
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso)
    expect(fromLocalInput("")).toBeNull()
  })
})
