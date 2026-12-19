import { describe, expect, it } from "bun:test";

import { checksOf, lowBranches, matchPhotoFiles, readinessOf, shortBranchNames, stockStatus, trendPct } from "../readiness";

describe("product readiness", () => {
  it("marks each check and scores the product", () => {
    const r = { missing_required: ["photo" as const], missing_recommended: ["brand" as const] };
    const checks = checksOf(r);
    expect(checks.find((c) => c.key === "photo")).toMatchObject({ ok: false, required: true, tab: "content" });
    expect(checks.find((c) => c.key === "brand")).toMatchObject({ ok: false, required: false });
    expect(checks.find((c) => c.key === "price")?.ok).toBe(true);
    expect(readinessOf(r)).toEqual({ done: 5, total: 7, pct: 71, tone: "red" });
    expect(readinessOf({ missing_required: [], missing_recommended: ["description"] }).tone).toBe("orange");
    expect(readinessOf({ missing_required: [], missing_recommended: [] })).toMatchObject({ done: 7, tone: "green" });
  });

  it("finds low branches and the sales trend", () => {
    const stock = [
      { location_id: "a", name: "Central", stocked: 3, reserved: 1, available: 2 },
      { location_id: "b", name: "North", stocked: 10, reserved: 0, available: 10 },
      { location_id: "c", name: "Lake", stocked: 0, reserved: 0, available: 0 },
    ];
    expect(lowBranches(stock)).toEqual(["Central"]);
    expect(trendPct(12, 10)).toBe(20);
    expect(trendPct(5, 0)).toBeNull();
  });

  it("matches photo files to products by SKU", () => {
    const rows = [
      { id: "p1", title: "Amoxicillin", skus: ["AMX500"] },
      { id: "p2", title: "Eye drops", skus: ["EYE10"] },
    ];
    const out = matchPhotoFiles([{ name: "AMX500.jpg" }, { name: "eye10-2.PNG" }, { name: "IMG_1.jpg" }], rows);
    expect(out.map((m) => m.product?.id ?? null)).toEqual(["p1", "p2", null]);
  });

  it("shortens branch names and sums up stock", () => {
    expect(shortBranchNames(["KX Central", "KX North Market", "kx Harbour"])).toEqual(["Central", "North Market", "Harbour"]);
    expect(shortBranchNames(["Central", "North"])).toEqual(["Central", "North"]);
    expect(shortBranchNames(["KX", "KX Central"])).toEqual(["KX", "KX Central"]);
    const b = (available: number) => ({ location_id: String(available), name: "x", stocked: available, reserved: 0, available });
    expect(stockStatus([b(0), b(0)])).toBe("out");
    expect(stockStatus([b(2), b(0), b(1)])).toBe("low");
    expect(stockStatus([b(2), b(9)])).toBe("in");
  });
});
