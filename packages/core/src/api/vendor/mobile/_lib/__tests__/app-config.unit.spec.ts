import { afterEach, describe, expect, it } from "bun:test"

import {
  compareVersions,
  enabledSignInMethods,
  mobileFeatures,
  updateNeeded,
} from "../app-config"

const saved = { ...process.env }
afterEach(() => {
  process.env = { ...saved }
})

describe("mobile app config", () => {
  it("compares versions numerically", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBe(1)
    expect(compareVersions("1.2", "1.2.0")).toBe(0)
    expect(compareVersions("2.0.0-beta", "2.0.1")).toBe(-1)
  })

  it("asks for an update below minimum or latest", () => {
    process.env.MOBILE_MIN_VERSION_ANDROID = "1.2.0"
    process.env.MOBILE_LATEST_VERSION_ANDROID = "1.4.0"
    expect(updateNeeded("android", "1.1.9")).toBe("required")
    expect(updateNeeded("android", "1.3.0")).toBe("recommended")
    expect(updateNeeded("android", "1.4.0")).toBe("none")
    expect(updateNeeded("ios", "0.0.1")).toBe("none")
  })

  it("reads feature switches as JSON or a list", () => {
    process.env.MOBILE_FEATURES = '{"products": true, "stock_edit": false, "x": "yes"}'
    expect(mobileFeatures()).toEqual({ products: true, stock_edit: false })
    process.env.MOBILE_FEATURES = "products, !stock_edit, bad value"
    expect(mobileFeatures()).toEqual({ products: true, stock_edit: false })
  })

  it("only lists known sign-in methods, email and password by default", () => {
    delete process.env.VENDOR_AUTH_METHODS
    expect(enabledSignInMethods().map((m) => m.id)).toEqual(["emailpass"])
    process.env.VENDOR_AUTH_METHODS = "unknown,emailpass"
    expect(enabledSignInMethods().map((m) => m.id)).toEqual(["emailpass"])
    process.env.VENDOR_AUTH_METHODS = "unknown"
    expect(enabledSignInMethods().map((m) => m.id)).toEqual(["emailpass"])
  })
})
