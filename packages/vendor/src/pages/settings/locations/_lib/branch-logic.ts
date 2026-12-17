/**
 * Pure helpers for Settings › Branches & delivery: branch status, setup
 * problems, slot summaries, the weekly slot grid, client-side coverage of a
 * draft delivery area, and the delivery fee a shopper pays. Kept free of
 * React so it can be unit tested.
 */

export type OpeningInterval = { open: string; close: string };
export type DayKey = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
export type OpeningHours = Partial<Record<DayKey, OpeningInterval[]>>;

/** Weekday index used by slot templates: 0 = Sunday. Shown Monday first. */
export const WEEKDAYS_MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;
export const DAY_KEYS: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export type BranchAreaType = "radius" | "polygon" | "pincodes" | "all";

export type BranchArea = {
  id?: string;
  area_name: string;
  area_type?: BranchAreaType | string | null;
  is_active?: boolean;
  center_lat?: number | null;
  center_lng?: number | null;
  radius_km?: number | null;
  polygon?: { type: "Polygon"; coordinates: number[][][] } | null;
  postal_codes?: string[] | null;
};

export type Branch = {
  id: string;
  name: string | null;
  is_active: boolean;
  is_online_enabled?: boolean;
  orders_paused?: boolean;
  orders_paused_until?: string | null;
  latitude: number | null;
  longitude: number | null;
  fulfillment_methods?: string[] | null;
  delivery_areas?: BranchArea[] | null;
  opening_hours?: OpeningHours | null;
  prep_minutes?: number;
  within12h_capacity?: number | null;
  location_kind?: string;
  address?: {
    address_1?: string | null;
    city?: string | null;
    province?: string | null;
    postal_code?: string | null;
    country_code?: string | null;
    phone?: string | null;
  } | null;
};

export type SlotTemplate = {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  cutoff_minutes: number;
  capacity: number;
  type: "standard" | "express";
  is_active: boolean;
};

export type SlotOverride = {
  id: string;
  date: string;
  is_closed: boolean;
  capacity_override: number | null;
};

export type TodaySlot = {
  key: string;
  start_time: string;
  end_time: string;
  type: "standard" | "express";
  capacity: number;
  booked: number;
  active_holds: number;
  remaining: number;
  available: boolean;
  reason?: string;
};

export type BranchSlots = {
  stock_location_id: string;
  timezone: string;
  prep_minutes: number;
  within12h_capacity: number | null;
  opening_hours?: OpeningHours | null;
  templates: SlotTemplate[];
  overrides: SlotOverride[];
  today_capacity: {
    date: string;
    is_closed: boolean;
    slots: TodaySlot[];
    within_12h: {
      capacity: number;
      booked: number;
      active_holds: number;
      remaining: number;
    } | null;
  };
};

// ---- Status ----------------------------------------------------------------

export type BranchStatusKind =
  | "off"
  | "stockOnly"
  | "paused"
  | "noArea"
  | "noSlots"
  | "open";

export const isStockOnly = (b: Branch) =>
  b.is_online_enabled === false || b.location_kind === "warehouse";

export const deliversHome = (b: Branch) =>
  !b.fulfillment_methods?.length || b.fulfillment_methods.includes("delivery");

export const activeAreas = (b: Branch) =>
  (b.delivery_areas ?? []).filter((a) => a.is_active !== false);

export const activeTemplates = (slots: BranchSlots | null | undefined) =>
  (slots?.templates ?? []).filter((t) => t.is_active);

/**
 * What a branch is doing for shoppers right now. `slots` is undefined while
 * loading (no slot verdict yet) and null when the store has no delivery slots.
 */
export function branchStatus(
  b: Branch,
  slots: BranchSlots | null | undefined
): BranchStatusKind {
  if (!b.is_active) return "off";
  if (isStockOnly(b)) return "stockOnly";
  if (b.orders_paused) return "paused";
  if (deliversHome(b) && activeAreas(b).length === 0) return "noArea";
  if (slots && activeTemplates(slots).length === 0) return "noSlots";
  return "open";
}

export type BranchIssue = {
  kind: "noArea" | "noSlots" | "noPin";
  tab: "area" | "slots" | "details";
};

/** Setup problems that stop or weaken online orders, worst first. */
export function branchIssues(
  b: Branch,
  slots: BranchSlots | null | undefined
): BranchIssue[] {
  if (!b.is_active || isStockOnly(b)) return [];
  const out: BranchIssue[] = [];
  if (deliversHome(b) && activeAreas(b).length === 0) out.push({ kind: "noArea", tab: "area" });
  if (slots && activeTemplates(slots).length === 0) out.push({ kind: "noSlots", tab: "slots" });
  if (b.latitude === null || b.longitude === null) out.push({ kind: "noPin", tab: "details" });
  return out;
}

// ---- Times -----------------------------------------------------------------

/** "09:00" → "9 AM", "12:30" → "12:30 PM". */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 && h < 24 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

/** "09:00"–"12:00" → "9 AM–12 PM"; drops the first suffix when both match. */
export function formatWindow(start: string, end: string): string {
  const a = formatClock(start);
  const b = formatClock(end);
  const sa = a.slice(-2);
  const sb = b.slice(-2);
  return sa === sb ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

/** Minutes → "30 minutes", "1 hour", "2 hours", "1 h 30 min". */
export function formatMinutes(min: number): { value: number; unit: "min" | "hour" | "hours" | "mixed" } {
  if (min < 60) return { value: min, unit: "min" };
  if (min % 60 === 0) return { value: min / 60, unit: min === 60 ? "hour" : "hours" };
  return { value: min, unit: "mixed" };
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

// ---- Today -----------------------------------------------------------------

export type TodaySummary = {
  booked: number;
  capacity: number;
  next: TodaySlot | null;
};

export function todaySummary(slots: BranchSlots | null | undefined): TodaySummary | null {
  if (!slots) return null;
  const today = slots.today_capacity;
  if (today.is_closed) return { booked: 0, capacity: 0, next: null };
  const standard = today.slots.filter((s) => s.type === "standard");
  return {
    booked: standard.reduce((n, s) => n + s.booked, 0),
    capacity: standard.reduce((n, s) => n + s.capacity, 0),
    next: standard.find((s) => s.available) ?? null,
  };
}

// ---- Opening hours ---------------------------------------------------------

export const DEFAULT_HOURS: OpeningInterval = { open: "09:00", close: "21:00" };

/** Hours per day, Monday first; a day with no interval is closed. */
export function hoursByDay(hours: OpeningHours | null | undefined): Array<{
  day: DayKey;
  interval: OpeningInterval | null;
}> {
  return WEEKDAYS_MON_FIRST.map((w) => {
    const day = DAY_KEYS[w];
    if (!hours) return { day, interval: DEFAULT_HOURS };
    const first = hours[day]?.[0];
    return { day, interval: first ? { open: first.open, close: first.close } : null };
  });
}

/** The one interval every day shares, or null when days differ or any is closed. */
export function uniformHours(hours: OpeningHours | null | undefined): OpeningInterval | null {
  const days = hoursByDay(hours);
  const first = days[0].interval;
  if (!first) return null;
  return days.every((d) => d.interval && d.interval.open === first.open && d.interval.close === first.close)
    ? first
    : null;
}

export function toOpeningHours(
  days: Array<{ day: DayKey; interval: OpeningInterval | null }>
): OpeningHours {
  const out: OpeningHours = {};
  for (const d of days) out[d.day] = d.interval ? [d.interval] : [];
  return out;
}

/** When the branch closes today, e.g. "21:00"; null when closed today. */
export function closesToday(hours: OpeningHours | null | undefined, now = new Date()): string | null {
  const day = DAY_KEYS[now.getDay()];
  if (!hours) return DEFAULT_HOURS.close;
  return hours[day]?.[0]?.close ?? null;
}

// ---- Weekly slot grid ------------------------------------------------------

export type SlotWindow = { start_time: string; end_time: string };
export type GridCell = { weekday: number; template: SlotTemplate | null };
export type SlotGrid = { windows: SlotWindow[]; rows: Array<{ weekday: number; cells: GridCell[] }> };

const windowKey = (w: SlotWindow) => `${w.start_time}-${w.end_time}`;

/** Standard templates laid out as days × time windows. */
export function buildSlotGrid(templates: SlotTemplate[]): SlotGrid {
  const standard = templates.filter((t) => t.type === "standard");
  const windows = [
    ...new Map(standard.map((t) => [windowKey(t), { start_time: t.start_time, end_time: t.end_time }])).values(),
  ].sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));
  const rows = WEEKDAYS_MON_FIRST.map((weekday) => ({
    weekday,
    cells: windows.map((w) => ({
      weekday,
      template:
        standard.find(
          (t) => t.weekday === weekday && t.start_time === w.start_time && t.end_time === w.end_time
        ) ?? null,
    })),
  }));
  return { windows, rows };
}

/** The value most standard templates share (capacity, cut-off), or null when there are none. */
export function commonValue(templates: SlotTemplate[], key: "capacity" | "cutoff_minutes"): number | null {
  const counts = new Map<number, number>();
  for (const t of templates.filter((x) => x.type === "standard")) {
    counts.set(t[key], (counts.get(t[key]) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

export const varies = (templates: SlotTemplate[], key: "capacity" | "cutoff_minutes") =>
  new Set(templates.filter((t) => t.type === "standard").map((t) => t[key])).size > 1;

// ---- Coverage --------------------------------------------------------------

export type CoveragePincode = {
  postal_code: string;
  latitude: number;
  longitude: number;
  covered_by: string[];
  requests: number;
};

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function inRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether a pincode prefix rule like "6950*" matches. */
export function matchesPincode(code: string, rule: string): boolean {
  const r = rule.trim();
  return r.endsWith("*") ? code.startsWith(r.slice(0, -1)) : code === r;
}

/** Does a (possibly unsaved) area cover a pincode's centre? */
export function areaCovers(area: BranchArea, p: Pick<CoveragePincode, "postal_code" | "latitude" | "longitude">): boolean {
  if (area.is_active === false) return false;
  switch (area.area_type) {
    case "all":
      return true;
    case "radius":
      return (
        typeof area.center_lat === "number" &&
        typeof area.center_lng === "number" &&
        typeof area.radius_km === "number" &&
        haversineKm(area.center_lat, area.center_lng, p.latitude, p.longitude) <= area.radius_km
      );
    case "polygon": {
      const ring = area.polygon?.coordinates?.[0];
      return !!ring && ring.length >= 3 && inRing(p.longitude, p.latitude, ring);
    }
    case "pincodes":
      return (area.postal_codes ?? []).some((rule) => matchesPincode(p.postal_code, rule));
    default:
      return false;
  }
}

/** Pincodes a branch's draft areas cover, with the other branches that also cover each. */
export function draftCoverage(
  branchId: string,
  areas: BranchArea[],
  pincodes: CoveragePincode[]
): Array<{ postal_code: string; others: string[] }> {
  return pincodes
    .filter((p) => areas.some((a) => areaCovers(a, p)))
    .map((p) => ({ postal_code: p.postal_code, others: p.covered_by.filter((id) => id !== branchId) }));
}

/** Requested, uncovered pincodes near a branch pin, nearest first. */
export function nearbyRequests(
  branch: Pick<Branch, "id" | "latitude" | "longitude">,
  pincodes: CoveragePincode[],
  maxKm = 8
): Array<CoveragePincode & { distance_km: number }> {
  if (branch.latitude === null || branch.longitude === null) return [];
  return pincodes
    .filter((p) => p.requests > 0 && p.covered_by.length === 0)
    .map((p) => ({
      ...p,
      distance_km:
        Math.round(haversineKm(branch.latitude as number, branch.longitude as number, p.latitude, p.longitude) * 10) / 10,
    }))
    .filter((p) => p.distance_km <= maxKm)
    .sort((a, b) => a.distance_km - b.distance_km);
}

// ---- Delivery fee ----------------------------------------------------------

export type ChargeRule = {
  base_amount: number;
  distance_tiers: Array<{ up_to_km: number; amount: number }>;
  free_above_subtotal: number | null;
  slot_type_surcharge: { express?: number; within_12h?: number };
  is_active: boolean;
};

/** Mirrors the checkout's delivery charge: base + distance tier + slot surcharge, base and tier waived above the free threshold. */
export function deliveryFee(
  rule: ChargeRule | null,
  input: { subtotal: number; distance_km: number | null; within12h: boolean }
): { amount: number; free: boolean } {
  if (!rule || !rule.is_active) return { amount: 0, free: true };
  const tiers = [...rule.distance_tiers].sort((a, b) => a.up_to_km - b.up_to_km);
  const tier =
    tiers.length && input.distance_km !== null
      ? (tiers.find((t) => (input.distance_km as number) <= t.up_to_km) ?? tiers[tiers.length - 1]).amount
      : 0;
  const free = rule.free_above_subtotal !== null && input.subtotal >= rule.free_above_subtotal;
  const surcharge = input.within12h ? (rule.slot_type_surcharge.within_12h ?? 0) : 0;
  return { amount: Math.max(0, (free ? 0 : rule.base_amount + tier) + surcharge), free };
}
