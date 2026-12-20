import { describe, expect, it } from "bun:test";
import { VendorPermissionArea, VendorPermissionGroup } from "@mercurjs/types";

import { areaLevel, keysForLevel, summarizeAccess } from "../role-summary";

const orders: VendorPermissionArea = {
  resource: "order",
  group: VendorPermissionGroup.ORDERS,
  label: "Orders",
  operations: ["read", "create", "update", "delete"],
  extras: [{ operation: "refund", label: "Refund" }],
};
const customers: VendorPermissionArea = {
  resource: "customer",
  group: VendorPermissionGroup.CUSTOMERS,
  label: "Customers",
  operations: ["read", "update"],
};

describe("role summary", () => {
  it("maps plain levels to permission keys", () => {
    expect(keysForLevel(orders, "none")).toEqual([]);
    expect(keysForLevel(orders, "view")).toEqual(["order:read"]);
    expect(keysForLevel(orders, "edit")).toEqual(["order:read", "order:create", "order:update"]);
    expect(keysForLevel(orders, "full")).toEqual([
      "order:read",
      "order:create",
      "order:update",
      "order:delete",
      "order:refund",
    ]);
  });

  it("reads the level back from keys, or custom", () => {
    expect(areaLevel(orders, new Set())).toBe("none");
    expect(areaLevel(orders, new Set(["order:read"]))).toBe("view");
    expect(areaLevel(orders, new Set(keysForLevel(orders, "edit")))).toBe("edit");
    expect(areaLevel(orders, new Set(keysForLevel(orders, "full")))).toBe("full");
    expect(areaLevel(orders, new Set(["order:read", "order:refund"]))).toBe("custom");
  });

  it("summarises areas, special actions and what is out of reach", () => {
    const summary = summarizeAccess([orders, customers], ["order:read", "order:refund"]);
    expect(summary.areas).toEqual([{ label: "Orders", level: "custom" }]);
    expect(summary.actions).toEqual(["Refund (orders)"]);
    expect(summary.none).toEqual(["Customers"]);
    expect(summary.everything).toBe(false);
    expect(summarizeAccess([orders, customers], [], true).everything).toBe(true);
  });
});
