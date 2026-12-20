import { describe, expect, test } from "bun:test";

import { actionLabel, dueFrom, formatMinutes, nextStatus, slotLabel, statusPath, tint, type StatusConfig } from "../order-logic";

const S = (status: string, display_name: string, rank: number): StatusConfig => ({ status, display_name, color: "#2563EB", rank });
const kx = [
  S("order_placed", "Order placed", 0),
  S("confirmed", "Confirmed", 1),
  S("preparing", "Preparing", 2),
  S("ready_for_pickup", "Ready for pickup", 3),
  S("out_for_delivery", "Out for delivery", 4),
  S("delivered", "Delivered", 5),
  S("cancelled", "Cancelled", 6),
];
const t = (key: string, opts?: Record<string, string>) => `${key}${opts?.name ? `:${opts.name}` : ""}`;

describe("order steps", () => {
  test("delivery and pickup orders take different packed steps", () => {
    expect(statusPath(kx, "delivery").map((s) => s.status)).not.toContain("ready_for_pickup");
    expect(statusPath(kx, "pickup").map((s) => s.status)).not.toContain("out_for_delivery");
    expect(nextStatus(kx, "preparing", "delivery")?.status).toBe("out_for_delivery");
    expect(nextStatus(kx, "preparing", "pickup")?.status).toBe("ready_for_pickup");
    expect(nextStatus(kx, "delivered", "pickup")).toBeNull();
  });

  test("follows a store that switched statuses off", () => {
    const lean = kx.filter((s) => s.status !== "confirmed" && s.status !== "preparing");
    expect(nextStatus(lean, "order_placed", "delivery")?.status).toBe("out_for_delivery");
    // An order sitting on a status that was switched off moves on.
    expect(nextStatus(lean, "confirmed", "delivery")?.status).toBe("out_for_delivery");
  });

  test("button labels use the store's own names", () => {
    expect(actionLabel(kx[1], t)).toBe("orderDesk.actions.confirm");
    expect(actionLabel(S("preparing", "Packing", 2), t)).toBe("orderDesk.actions.start:packing");
    expect(actionLabel(S("out_for_delivery", "On the way", 4), t)).toBe("orderDesk.actions.mark:on the way");
    expect(actionLabel(S("confirmed", "Accepted", 1), t)).toBe("orderDesk.actions.mark:accepted");
  });
});

describe("time", () => {
  const now = new Date("2026-12-18T10:00:00");
  test("time left to the slot end for deliveries, slot start for pickups", () => {
    const slot = { starts_at: "2026-12-18T10:30:00", ends_at: "2026-12-18T12:00:00" };
    expect(dueFrom(slot, "delivery", now)).toEqual({ minutes: 120, late: false, urgent: false });
    expect(dueFrom(slot, "pickup", now)).toEqual({ minutes: 30, late: false, urgent: true });
    expect(dueFrom({ starts_at: "2026-12-18T08:00:00", ends_at: "2026-12-18T09:00:00" }, "delivery", now)?.late).toBe(true);
    expect(dueFrom(null, "delivery", now)).toBeNull();
  });
  test("formats minutes and slots", () => {
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(130)).toBe("2 h 10 min");
    expect(formatMinutes(-60)).toBe("1 h");
    const label = slotLabel({ starts_at: "2026-12-18T15:00:00", ends_at: "2026-12-18T18:00:00" }, { today: "Today", tomorrow: "Tomorrow" }, now);
    expect(label?.startsWith("Today, ")).toBe(true);
  });
  test("tints a status colour", () => {
    expect(tint("#2563EB")).toBe("rgba(37,99,235,0.12)");
    expect(tint(null)).toBe("rgba(113,113,122,0.12)");
  });
});
