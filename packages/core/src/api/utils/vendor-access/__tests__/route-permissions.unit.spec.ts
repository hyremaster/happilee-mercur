import { describe, expect, it } from "bun:test"
import fs from "fs"
import path from "path"

import {
  ALL_VENDOR_PERMISSION_KEYS,
  expandImpliedVendorPermissions,
  isVendorPermissionKey,
  isVendorResourceEnabled,
  SELLER_ROLE_PERMISSIONS,
  StoreFeatureKey,
  vendorPermissionKey,
} from "@mercurjs/types"

import {
  matchVendorRoute,
  MEMBER,
  PUBLIC,
  VENDOR_ROUTE_RULES,
  VendorRouteAccess,
} from "../route-permissions"

const VENDOR_DIR = path.resolve(__dirname, "../../../vendor")

/** Every `route.ts` under api/vendor as [method, sample path]. */
const vendorRoutes = (): [string, string][] => {
  const out: [string, string][] = []
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (entry.name !== "route.ts") {
        continue
      }
      const rel = path.relative(VENDOR_DIR, path.dirname(full))
      const urlPath =
        "/vendor/" +
        rel
          .split(path.sep)
          .map((segment) => (segment.startsWith("[") ? "sample_id" : segment))
          .join("/")
      const content = fs.readFileSync(full, "utf-8")
      for (const method of ["GET", "POST", "DELETE"]) {
        if (new RegExp(`export\\s+(const|async function|function)\\s+${method}\\b`).test(content)) {
          out.push([method, urlPath.replace(/\/$/, "")])
        }
      }
    }
  }
  walk(VENDOR_DIR)
  return out
}

const describeAccess = (access: VendorRouteAccess | undefined) =>
  access === undefined
    ? "none"
    : access === MEMBER || access === PUBLIC
      ? access
      : vendorPermissionKey(access.resource, access.operation)

describe("vendor route permissions", () => {
  it("has a rule for every vendor route file and method", () => {
    const routes = vendorRoutes()
    expect(routes.length).toBeGreaterThan(150)

    const missing = routes
      .filter(([method, url]) => !matchVendorRoute(method, url)?.access)
      .map(([method, url]) => `${method} ${url}`)

    expect(missing).toEqual([])
  })

  it("only names permissions that exist in the catalogue", () => {
    const unknown: string[] = []
    for (const rule of VENDOR_ROUTE_RULES) {
      for (const access of Object.values(rule.methods)) {
        if (access && access !== MEMBER && access !== PUBLIC) {
          const key = vendorPermissionKey(access.resource, access.operation)
          if (!isVendorPermissionKey(key)) {
            unknown.push(`${rule.path}: ${key}`)
          }
        }
      }
    }
    expect(unknown).toEqual([])
  })

  it("matches the specific rule before a broader one", () => {
    const cases: [string, string, string][] = [
      ["POST", "/vendor/sellers/me", "seller:update"],
      ["GET", "/vendor/sellers/me", MEMBER],
      ["GET", "/vendor/sellers/sel_1/members/me", MEMBER],
      ["GET", "/vendor/sellers/sel_1/members/invites", "seller_member:read"],
      ["DELETE", "/vendor/sellers/sel_1/members/mem_1", "seller_member:delete"],
      ["POST", "/vendor/orders/ord_1/cancel", "order:cancel"],
      ["POST", "/vendor/orders/ord_1/fulfillments/ful_1/shipments", "order:fulfill"],
      ["POST", "/vendor/payments/pay_1/refund", "order:refund"],
      ["GET", "/vendor/promotions/rule-attribute-options/rules", "promotion:read"],
      ["GET", "/vendor/promotions/promo_1/rules", "promotion:read"],
      ["POST", "/vendor/products/prod_1/sale-rules", "sale_rule:update"],
      ["POST", "/vendor/products/prod_1/variants/var_1", "product:update"],
      ["POST", "/vendor/inventory-items/location-levels/batch", "inventory:update"],
      ["GET", "/vendor/store-onboarding/drafts/d_1", PUBLIC],
      ["GET", "/vendor/store-onboarding/check-handle", PUBLIC],
      ["GET", "/vendor/store-onboarding/sel_1/payment-gateways", "payment_gateway:read"],
      ["POST", "/vendor/refill-reminders/dispatches/rd_1/approve", "refill_reminder:update"],
      ["GET", "/vendor/orders?limit=20", "order:read"],
    ]
    for (const [method, url, expected] of cases) {
      expect(`${method} ${url} -> ${describeAccess(matchVendorRoute(method, url)?.access)}`).toBe(
        `${method} ${url} -> ${expected}`
      )
    }
  })

  it("takes the store from the path on store-onboarding settings routes", () => {
    const match = matchVendorRoute("POST", "/vendor/store-onboarding/sel_9/locations/sloc_1")
    expect(match?.rule.sellerParam).toBe("id")
    expect(match?.params.id).toBe("sel_9")
  })

  it("refuses methods and routes that have no rule", () => {
    expect(matchVendorRoute("DELETE", "/vendor/orders/ord_1")?.access).toBeUndefined()
    expect(matchVendorRoute("GET", "/vendor/not-a-route")).toBeUndefined()
  })
})

describe("vendor permission catalogue", () => {
  it("gives built-in roles only real permissions, with read implied", () => {
    for (const permissions of Object.values(SELLER_ROLE_PERMISSIONS)) {
      if (permissions === "*") {
        continue
      }
      expect(permissions.filter((key) => !isVendorPermissionKey(key))).toEqual([])
      expect(expandImpliedVendorPermissions(permissions)).toEqual(permissions)
    }
  })

  it("adds read when another action of the area is granted", () => {
    expect(expandImpliedVendorPermissions(["order:refund"])).toEqual([
      "order:read",
      "order:refund",
    ])
    expect(expandImpliedVendorPermissions(["nope:read"])).toEqual([])
  })

  it("hides feature areas the store doesn't have", () => {
    expect(isVendorResourceEnabled("refill_reminder", {})).toBe(false)
    expect(
      isVendorResourceEnabled("refill_reminder", { [StoreFeatureKey.REFILL_REMINDERS]: true })
    ).toBe(true)
    expect(isVendorResourceEnabled("order", {})).toBe(true)
  })

  it("has unique permission keys", () => {
    expect(new Set(ALL_VENDOR_PERMISSION_KEYS).size).toBe(ALL_VENDOR_PERMISSION_KEYS.length)
  })
})
