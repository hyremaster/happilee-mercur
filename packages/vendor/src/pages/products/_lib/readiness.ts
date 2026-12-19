import type { ProductBranchStock, ProductOverviewRow, ProductRecommendedCheck, ProductRequiredCheck } from "@mercurjs/types";

export const LOW_STOCK = 3;

export type CheckKey = ProductRequiredCheck | ProductRecommendedCheck;
export type CheckTab = "content" | "price" | "attributes" | "stock";

/** The six things a product is checked for, in the order they show. */
export const CHECKS: { key: CheckKey; required: boolean; tab: CheckTab }[] = [
  { key: "photo", required: true, tab: "content" },
  { key: "category", required: true, tab: "content" },
  { key: "price", required: true, tab: "price" },
  { key: "attributes", required: true, tab: "attributes" },
  { key: "stock", required: false, tab: "stock" },
  { key: "description", required: false, tab: "content" },
  { key: "brand", required: false, tab: "content" },
];

export type CheckState = { key: CheckKey; required: boolean; tab: CheckTab; ok: boolean };

export const checksOf = (r: Pick<ProductOverviewRow, "missing_required" | "missing_recommended">): CheckState[] =>
  CHECKS.map((c) => ({
    ...c,
    ok: !(c.required ? (r.missing_required as CheckKey[]) : (r.missing_recommended as CheckKey[])).includes(c.key),
  }));

export type Readiness = { done: number; total: number; pct: number; tone: "red" | "orange" | "green" };

export const readinessOf = (r: Pick<ProductOverviewRow, "missing_required" | "missing_recommended">): Readiness => {
  const checks = checksOf(r);
  const done = checks.filter((c) => c.ok).length;
  const tone = r.missing_required.length ? "red" : r.missing_recommended.length ? "orange" : "green";
  return { done, total: checks.length, pct: Math.round((done / checks.length) * 100), tone };
};

export const stockTone = (s: Pick<ProductBranchStock, "available">): "red" | "orange" | "neutral" =>
  s.available === 0 ? "red" : s.available <= LOW_STOCK ? "orange" : "neutral";

export const lowBranches = (stock: ProductBranchStock[]) => stock.filter((s) => s.available > 0 && s.available <= LOW_STOCK).map((s) => s.name);

/** Change in units sold against the 30 days before, as a whole percent; null when there's nothing to compare. */
export const trendPct = (sold: number, prev: number): number | null => {
  if (!prev) return null;
  return Math.round(((sold - prev) / prev) * 100);
};

export const money = (amount: number | null | undefined, currency: string) => {
  if (amount === null || amount === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(amount);
  } catch {
    return `${amount}`;
  }
};

/** Short initials for a product without a photo. */
export const initials = (title: string) =>
  title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Match photo files named after SKUs, e.g. AMX500.jpg or AMX500-2.jpg. */
export const matchPhotoFiles = <F extends { name: string }>(files: F[], rows: Pick<ProductOverviewRow, "id" | "title" | "skus">[]) => {
  const bySku = new Map<string, { id: string; title: string }>();
  for (const r of rows) for (const s of r.skus) bySku.set(s.toLowerCase(), { id: r.id, title: r.title });
  return files.map((file) => {
    const base = file.name.replace(/\.[^.]+$/, "").toLowerCase();
    const sku = base.replace(/-\d+$/, "");
    const hit = bySku.get(base) ?? bySku.get(sku) ?? null;
    return { file, product: hit };
  });
};

/** Branch names without the words every branch shares at the start, e.g. "KX Central" → "Central". */
export const shortBranchNames = (names: string[]): string[] => {
  if (names.length < 2) return names;
  const split = names.map((n) => n.split(/\s+/));
  let shared = 0;
  while (split.every((w) => w.length > shared + 1 && w[shared]!.toLowerCase() === split[0]![shared]!.toLowerCase())) shared += 1;
  return split.map((w) => w.slice(shared).join(" "));
};

export type StockStatus = "out" | "low" | "in";

/** Out everywhere, low wherever it is stocked, or in stock. */
export const stockStatus = (stock: ProductBranchStock[]): StockStatus => {
  const stocked = stock.filter((s) => s.available > 0);
  if (!stocked.length) return "out";
  return stocked.every((s) => s.available <= LOW_STOCK) ? "low" : "in";
};
