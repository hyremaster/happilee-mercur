import { describe, expect, it } from "bun:test"

import { inQuietHours } from "../push"

// 2026-12-20 16:30 UTC = 22:00 in India (UTC+5:30).
const at = (iso: string) => new Date(iso)

describe("quiet hours", () => {
  it("handles a window across midnight", () => {
    expect(inQuietHours("21:00", "07:00", "Asia/Kolkata", at("2026-12-20T16:30:00Z"))).toBe(true)
    expect(inQuietHours("21:00", "07:00", "Asia/Kolkata", at("2026-12-20T00:30:00Z"))).toBe(true)
    expect(inQuietHours("21:00", "07:00", "Asia/Kolkata", at("2026-12-20T06:30:00Z"))).toBe(false)
  })

  it("handles a window within one day", () => {
    expect(inQuietHours("13:00", "15:00", "Asia/Kolkata", at("2026-12-20T08:00:00Z"))).toBe(true)
    expect(inQuietHours("13:00", "15:00", "Asia/Kolkata", at("2026-12-20T10:00:00Z"))).toBe(false)
  })

  it("is off when unset, equal or unreadable", () => {
    expect(inQuietHours(null, null, "Asia/Kolkata")).toBe(false)
    expect(inQuietHours("10:00", "10:00", "Asia/Kolkata")).toBe(false)
    expect(inQuietHours("bad", "07:00", "Asia/Kolkata")).toBe(false)
    expect(inQuietHours("21:00", "07:00", "Not/AZone")).toBe(false)
  })
})
