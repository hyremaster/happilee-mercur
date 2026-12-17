/**
 * Pure helpers for the Orders pages: the store's status path for an order,
 * the next step and its button label, how much time is left, and payment.
 * Mirrors the backend rules in order-status-transitions.ts.
 */

export type StatusConfig = {
  status: string;
  display_name: string;
  color: string | null;
  rank: number;
};

export type FulfillmentType = "delivery" | "pickup" | null;
export type StockMode = "pos" | "manual";

const FINISHED = ["delivered", "cancelled"];
export const PACKED = ["ready_for_pickup", "out_for_delivery"];
export const isFinished = (status: string) => FINISHED.includes(status);

const DEFAULT_RANK: Record<string, number> = {
  order_placed: 0,
  confirmed: 1,
  preparing: 2,
  ready_for_pickup: 3,
  out_for_delivery: 4,
  delivered: 5,
  cancelled: 6,
};

/** The store's active statuses this order moves through, in order. */
export function statusPath(statuses: StatusConfig[], method: FulfillmentType): StatusConfig[] {
  const skip = method === "pickup" ? "out_for_delivery" : method === "delivery" ? "ready_for_pickup" : null;
  return [...statuses]
    .sort((a, b) => a.rank - b.rank)
    .filter((s) => s.status !== "cancelled" && s.status !== skip);
}

/** The status an order moves to next, or null when it's finished. */
export function nextStatus(statuses: StatusConfig[], current: string, method: FulfillmentType): StatusConfig | null {
  if (isFinished(current)) return null;
  const path = statusPath(statuses, method);
  const i = path.findIndex((s) => s.status === current);
  if (i >= 0) return path[i + 1] ?? null;
  const rank = statuses.find((s) => s.status === current)?.rank ?? DEFAULT_RANK[current] ?? -1;
  return path.find((s) => s.rank > rank) ?? null;
}

/** Button text for moving to a status, built from the store's own name for it. */
export function actionLabel(next: StatusConfig, t: (key: string, opts?: Record<string, string>) => string): string {
  const name = next.display_name;
  if (next.status === "confirmed" && name.trim().toLowerCase() === "confirmed") return t("orderDesk.actions.confirm");
  if (next.status === "preparing") return t("orderDesk.actions.start", { name: name.toLowerCase() });
  return t("orderDesk.actions.mark", { name: name.toLowerCase() });
}

/** Light background for a status colour. */
export function tint(color: string | null | undefined): string {
  const hex = (color ?? "#71717A").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return "rgba(113,113,122,0.12)";
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0.12)`;
}

export type Due = { minutes: number; late: boolean; urgent: boolean };

/** Minutes until the slot ends (delivery) or starts (pickup); null without a slot. */
export function dueFrom(
  slot: { starts_at?: string | null; ends_at?: string | null } | null | undefined,
  method: FulfillmentType,
  now: Date = new Date()
): Due | null {
  const at = method === "pickup" ? slot?.starts_at ?? slot?.ends_at : slot?.ends_at;
  if (!at) return null;
  const minutes = Math.round((new Date(at).getTime() - now.getTime()) / 60000);
  return { minutes, late: minutes < 0, urgent: minutes <= 60 };
}

/** "45 min", "2 h 10 min". */
export function formatMinutes(min: number): string {
  const m = Math.abs(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

/** "11:40 AM". */
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "Today, 3–6 PM" / "18 Dec, 9 AM–12 PM". */
export function slotLabel(
  slot: { starts_at?: string | null; ends_at?: string | null } | null | undefined,
  words: { today: string; tomorrow: string },
  now = new Date()
): string | null {
  if (!slot?.starts_at || !slot.ends_at) return null;
  const s = new Date(slot.starts_at);
  const sameDay = s.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day = sameDay ? words.today : s.toDateString() === tomorrow.toDateString() ? words.tomorrow : s.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `${day}, ${clock(slot.starts_at)}–${clock(slot.ends_at)}`;
}

/** Minutes since a time. */
export const minutesSince = (iso: string, now = new Date()) => Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));

/** How long an order may wait on its first status before it's flagged. */
export const WAIT_LIMIT_MIN = 5;
