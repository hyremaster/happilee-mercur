import { describe, expect, it } from "bun:test"

import { isRouteAllowed, routePermission } from "../route-permissions"

describe("vendor panel route permissions", () => {
  it("asks create/edit pages for more than their list", () => {
    expect(routePermission("/products")).toBe("product:read")
    expect(routePermission("/products/prod_1")).toBe("product:read")
    expect(routePermission("/products/create")).toBe("product:create")
    expect(routePermission("/products/prod_1/edit")).toBe("product:update")
    expect(routePermission("/settings/locations/create")).toBe("location:create")
    expect(routePermission("/settings/users/roles/create")).toBe("seller_member:read")
    expect(routePermission("/settings/users/selmem_1/access")).toBe("seller_member:update")
    expect(routePermission("/price-lists")).toBe("sale:read")
  })

  it("leaves pages without a rule open", () => {
    expect(routePermission("/settings/profile")).toBeUndefined()
    expect(isRouteAllowed("/settings/profile", { permissions: [] })).toBe(true)
  })

  it("allows while access is loading, refuses once known", () => {
    expect(isRouteAllowed("/orders", undefined)).toBe(true)
    expect(isRouteAllowed("/orders", { permissions: [] })).toBe(false)
    expect(isRouteAllowed("/orders/ord_1", { permissions: ["order:read"] })).toBe(true)
  })
})
