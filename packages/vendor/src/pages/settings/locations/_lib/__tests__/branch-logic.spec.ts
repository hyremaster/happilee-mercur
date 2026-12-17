import { describe, expect, test } from "bun:test";

import {
  areaCovers,
  branchIssues,
  branchStatus,
  buildSlotGrid,
  closesToday,
  commonValue,
  deliveryFee,
  draftCoverage,
  formatWindow,
  nearbyRequests,
  todaySummary,
  uniformHours,
  type Branch,
  type BranchSlots,
  type ChargeRule,
  type CoveragePincode,
  type SlotTemplate,
} from "../branch-logic";

const branch = (patch: Partial<Branch> = {}): Branch => ({
  id: "b1",
  name: "Central",
  is_active: true,
  latitude: 10,
  longitude: 76,
  fulfillment_methods: ["delivery"],
  delivery_areas: [{ area_name: "5 km", area_type: "radius", center_lat: 10, center_lng: 76, radius_km: 5 }],
  ...patch,
});

const template = (patch: Partial<SlotTemplate> = {}): SlotTemplate => ({
  id: "t",
  weekday: 1,
  start_time: "09:00",
  end_time: "12:00",
  cutoff_minutes: 120,
  capacity: 25,
  type: "standard",
  is_active: true,
  ...patch,
});

const slots = (templates: SlotTemplate[], today: BranchSlots["today_capacity"]["slots"] = []): BranchSlots => ({
  stock_location_id: "b1",
  timezone: "Asia/Kolkata",
  prep_minutes: 30,
  within12h_capacity: null,
  templates,
  overrides: [],
  today_capacity: { date: "2026-12-17", is_closed: false, slots: today, within_12h: null },
});

describe("branchStatus", () => {
  test("open with an area and slots", () => {
    expect(branchStatus(branch(), slots([template()]))).toBe("open");
  });
  test("switched off, stock only and paused win over setup problems", () => {
    expect(branchStatus(branch({ is_active: false, delivery_areas: [] }), null)).toBe("off");
    expect(branchStatus(branch({ is_online_enabled: false }), null)).toBe("stockOnly");
    expect(branchStatus(branch({ location_kind: "warehouse" }), null)).toBe("stockOnly");
    expect(branchStatus(branch({ orders_paused: true, delivery_areas: [] }), null)).toBe("paused");
  });
  test("no area or no slots stop orders", () => {
    expect(branchStatus(branch({ delivery_areas: [] }), slots([template()]))).toBe("noArea");
    expect(branchStatus(branch(), slots([template({ is_active: false })]))).toBe("noSlots");
  });
  test("a pickup-only branch needs no delivery area", () => {
    expect(branchStatus(branch({ fulfillment_methods: ["pickup"], delivery_areas: [] }), null)).toBe("open");
  });
  test("no slot verdict while slots are loading or the feature is off", () => {
    expect(branchStatus(branch(), undefined)).toBe("open");
    expect(branchStatus(branch(), null)).toBe("open");
  });
});

describe("branchIssues", () => {
  test("lists missing area, slots and pin, and none for stock-only branches", () => {
    const b = branch({ delivery_areas: [], latitude: null, longitude: null });
    expect(branchIssues(b, slots([])).map((i) => i.kind)).toEqual(["noArea", "noSlots", "noPin"]);
    expect(branchIssues(branch({ is_online_enabled: false, delivery_areas: [] }), slots([]))).toEqual([]);
  });
});

describe("times", () => {
  test("formats windows the way shoppers read them", () => {
    expect(formatWindow("09:00", "12:00")).toBe("9 AM–12 PM");
    expect(formatWindow("15:00", "18:00")).toBe("3–6 PM");
    expect(formatWindow("12:30", "14:00")).toBe("12:30–2 PM");
  });
  test("uniform hours and today's closing", () => {
    const every = { open: "08:00", close: "22:00" };
    const hours = { sun: [every], mon: [every], tue: [every], wed: [every], thu: [every], fri: [every], sat: [every] };
    expect(uniformHours(hours)).toEqual(every);
    expect(uniformHours({ ...hours, sun: [] })).toBeNull();
    expect(closesToday({ ...hours, wed: [] }, new Date("2026-12-16T10:00:00"))).toBeNull();
    expect(closesToday(null)).toBe("21:00");
  });
});

describe("todaySummary", () => {
  test("adds up standard slots and finds the next one still open", () => {
    const s = slots([], [
      { key: "a", start_time: "09:00", end_time: "12:00", type: "standard", capacity: 25, booked: 22, active_holds: 0, remaining: 3, available: false },
      { key: "b", start_time: "15:00", end_time: "18:00", type: "standard", capacity: 25, booked: 9, active_holds: 3, remaining: 13, available: true },
      { key: "c", start_time: "15:00", end_time: "16:00", type: "express", capacity: 5, booked: 5, active_holds: 0, remaining: 0, available: false },
    ]);
    expect(todaySummary(s)).toEqual(expect.objectContaining({ booked: 31, capacity: 50 }));
    expect(todaySummary(s)?.next?.key).toBe("b");
  });
});

describe("slot grid", () => {
  test("lays standard templates out as days × windows", () => {
    const grid = buildSlotGrid([
      template({ id: "1", weekday: 1, start_time: "15:00", end_time: "18:00" }),
      template({ id: "2", weekday: 1 }),
      template({ id: "3", weekday: 0 }),
      template({ id: "4", weekday: 2, type: "express" }),
    ]);
    expect(grid.windows.map((w) => w.start_time)).toEqual(["09:00", "15:00"]);
    expect(grid.rows[0].weekday).toBe(1);
    expect(grid.rows[0].cells.map((c) => c.template?.id ?? null)).toEqual(["2", "1"]);
    expect(grid.rows[6].weekday).toBe(0);
    expect(grid.rows[1].cells.every((c) => c.template === null)).toBe(true);
  });
  test("common capacity is the most frequent value", () => {
    expect(commonValue([template({ capacity: 20 }), template({ capacity: 25 }), template({ capacity: 25 })], "capacity")).toBe(25);
    expect(commonValue([], "capacity")).toBeNull();
  });
});

describe("coverage", () => {
  const near: CoveragePincode = { postal_code: "600001", latitude: 10.01, longitude: 76, covered_by: ["b2"], requests: 0 };
  const far: CoveragePincode = { postal_code: "600050", latitude: 10.2, longitude: 76, covered_by: [], requests: 4 };

  test("radius, pincode list and prefix rules", () => {
    const radius = branch().delivery_areas![0];
    expect(areaCovers(radius, near)).toBe(true);
    expect(areaCovers(radius, far)).toBe(false);
    expect(areaCovers({ area_name: "p", area_type: "pincodes", postal_codes: ["6000*"] }, far)).toBe(true);
    expect(areaCovers({ ...radius, is_active: false }, near)).toBe(false);
  });
  test("polygon areas", () => {
    const square = {
      area_name: "sq",
      area_type: "polygon",
      polygon: { type: "Polygon" as const, coordinates: [[[75.9, 9.9], [76.1, 9.9], [76.1, 10.1], [75.9, 10.1], [75.9, 9.9]]] },
    };
    expect(areaCovers(square, near)).toBe(true);
    expect(areaCovers(square, far)).toBe(false);
  });
  test("draft coverage names the other branches that also cover a pincode", () => {
    expect(draftCoverage("b1", branch().delivery_areas!, [near, far])).toEqual([{ postal_code: "600001", others: ["b2"] }]);
  });
  test("nearby requests are uncovered requested pincodes, nearest first", () => {
    // 600050 is ~22 km away: outside the default 8 km, inside 30 km.
    expect(nearbyRequests(branch(), [near, far])).toEqual([]);
    expect(nearbyRequests(branch(), [near, far], 30).map((p) => p.postal_code)).toEqual(["600050"]);
    expect(nearbyRequests(branch({ latitude: null }), [far], 30)).toEqual([]);
  });
});

describe("deliveryFee", () => {
  const rule: ChargeRule = {
    is_active: true,
    base_amount: 40,
    free_above_subtotal: 499,
    distance_tiers: [
      { up_to_km: 5, amount: 0 },
      { up_to_km: 10, amount: 20 },
    ],
    slot_type_surcharge: { within_12h: 30 },
  };
  test("matches checkout: base plus distance tier, waived from the free threshold", () => {
    expect(deliveryFee(rule, { subtotal: 350, distance_km: 2, within12h: false })).toEqual({ amount: 40, free: false });
    expect(deliveryFee(rule, { subtotal: 350, distance_km: 7, within12h: false }).amount).toBe(60);
    expect(deliveryFee(rule, { subtotal: 350, distance_km: 25, within12h: false }).amount).toBe(60);
    expect(deliveryFee(rule, { subtotal: 499, distance_km: 7, within12h: false })).toEqual({ amount: 0, free: true });
  });
  test("the within-12-hours extra applies even on free carts", () => {
    expect(deliveryFee(rule, { subtotal: 600, distance_km: 2, within12h: true }).amount).toBe(30);
  });
  test("no fee when the rule is off or missing", () => {
    expect(deliveryFee({ ...rule, is_active: false }, { subtotal: 0, distance_km: 2, within12h: true }).amount).toBe(0);
    expect(deliveryFee(null, { subtotal: 0, distance_km: null, within12h: false }).amount).toBe(0);
  });
});
