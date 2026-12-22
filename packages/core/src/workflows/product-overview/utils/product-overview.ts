import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type {
  ProductBranchStock,
  ProductOverviewHealth,
  ProductOverviewRow,
  ProductOverviewSort,
  ProductOverviewView,
  ProductRecommendedCheck,
  ProductRequiredCheck,
} from "@mercurjs/types"

import { listBranchRoutingStates } from "../../marketplace-profile/utils/branch-coverage"
import { loadVariantPricing } from "../../store-pricing"
import { loadProductSummaries, type ProductSummary } from "./product-summary"

const num = (v: unknown): number => {
  if (typeof v === "number") return v
  if (typeof v === "string") return Number(v) || 0
  if (v && typeof v === "object" && "numeric" in v) return Number((v as { numeric: unknown }).numeric) || 0
  return Number(v) || 0
}

export async function sellerProductIds(container: MedusaContainer, sellerId: string): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product_seller", fields: ["product_id"], filters: { seller_id: sellerId } })
  return (data as { product_id: string }[]).map((r) => r.product_id)
}

/**
 * Full rows for the products shown: the summary plus exact prices (as shoppers
 * pay them), stock per branch and the names of missing required attributes.
 */
export async function enrichSummaries(
  container: MedusaContainer,
  sellerId: string,
  summaries: ProductSummary[],
  options: { now?: Date; branch_ids?: string[] | null } = {}
): Promise<ProductOverviewRow[]> {
  if (!summaries.length) return []
  const ids = summaries.map((s) => s.id)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const missingAttrIds = [...new Set(summaries.flatMap((s) => s.missing_attribute_ids))]
  const [pricing, allBranches, { data: variantData }, { data: attrData }] = await Promise.all([
    loadVariantPricing(container, sellerId, { product_ids: ids }, { now: options.now }),
    listBranchRoutingStates(container, sellerId),
    query.graph({ entity: "product_variant", fields: ["id", "product_id", "inventory_items.inventory_item_id"], filters: { product_id: ids } }),
    missingAttrIds.length
      ? query.graph({ entity: "attribute", fields: ["id", "name"], filters: { id: missingAttrIds } })
      : Promise.resolve({ data: [] as unknown[] }),
  ])
  const variants = variantData as { id: string; product_id: string; inventory_items?: { inventory_item_id: string }[] | null }[]
  const attrName = new Map((attrData as { id: string; name: string }[]).map((a) => [a.id, a.name]))
  const itemsByProduct = new Map<string, string[]>()
  for (const v of variants) {
    const arr = itemsByProduct.get(v.product_id) ?? []
    arr.push(...(v.inventory_items ?? []).map((i) => i.inventory_item_id))
    itemsByProduct.set(v.product_id, arr)
  }
  const itemIds = [...new Set([...itemsByProduct.values()].flat())]
  const visible = options.branch_ids
  const branches = visible ? allBranches.filter((b) => visible.includes(b.id)) : allBranches
  const branchIds = branches.map((b) => b.id)
  const { data: levelData } = itemIds.length && branchIds.length
    ? await query.graph({
        entity: "inventory_level",
        fields: ["inventory_item_id", "location_id", "stocked_quantity", "reserved_quantity"],
        filters: { inventory_item_id: itemIds, location_id: branchIds },
      })
    : { data: [] as unknown[] }
  const levels = new Map<string, { stocked: number; reserved: number }>()
  for (const l of levelData as { inventory_item_id: string; location_id: string; stocked_quantity: unknown; reserved_quantity: unknown }[]) {
    levels.set(`${l.inventory_item_id}:${l.location_id}`, { stocked: num(l.stocked_quantity), reserved: num(l.reserved_quantity) })
  }
  const priceByProduct = new Map<string, typeof pricing.variants>()
  for (const v of pricing.variants) {
    const arr = priceByProduct.get(v.product_id) ?? []
    arr.push(v)
    priceByProduct.set(v.product_id, arr)
  }

  return summaries.map((s): ProductOverviewRow => {
    const prices = priceByProduct.get(s.id) ?? []
    const mrps = prices.map((v) => v.mrp).filter((x): x is number => x !== null && x > 0)
    const pays = prices.map((v) => v.effective_price).filter((x): x is number => x !== null && x > 0)
    const items = itemsByProduct.get(s.id) ?? []
    const stock: ProductBranchStock[] = branches.map((b) => {
      let stocked = 0
      let reserved = 0
      for (const i of items) {
        const l = levels.get(`${i}:${b.id}`)
        if (l) {
          stocked += l.stocked
          reserved += l.reserved
        }
      }
      return { location_id: b.id, name: b.name, stocked, reserved, available: Math.max(stocked - reserved, 0) }
    })
    return {
      id: s.id,
      title: s.title,
      handle: "",
      status: s.status,
      is_live: s.is_live,
      thumbnail: s.thumbnail,
      image_count: s.image_count,
      description_length: s.description_length,
      brand: s.brand,
      categories: s.categories,
      skus: s.skus,
      variant_count: s.variant_count,
      is_synced: s.is_synced,
      currency_code: pricing.currency_code,
      mrp: mrps.length ? Math.min(...mrps) : s.mrp,
      price: pays.length ? Math.min(...pays) : null,
      discount_pct: Math.max(0, ...prices.map((v) => v.discount_pct)),
      on_sale: prices.some((v) => !!v.public_sale),
      stock,
      available_total: s.available_total,
      sold_30d: s.sold_30d,
      sold_prev_30d: s.sold_prev_30d,
      revenue_30d: s.revenue_30d,
      missing_required: s.missing_required,
      missing_recommended: s.missing_recommended,
      missing_attributes: s.missing_attribute_ids.map((id) => ({ id, name: attrName.get(id) ?? id })),
      can_go_live: s.can_go_live,
      updated_at: s.updated_at,
    }
  })
}

/** Full rows for some of the store's products, or all of them (slow on a big catalogue). */
export async function buildProductOverview(
  container: MedusaContainer,
  sellerId: string,
  options: { product_ids?: string[]; now?: Date; branch_ids?: string[] | null } = {}
): Promise<ProductOverviewRow[]> {
  return enrichSummaries(container, sellerId, await loadProductSummaries(container, sellerId, options.product_ids, options.branch_ids), options)
}

export function inView(r: ProductSummary, view: ProductOverviewView): boolean {
  switch (view) {
    case "live": return r.is_live
    case "not_live": return !r.is_live
    case "ready": return !r.is_live && r.can_go_live
    // Something stops it selling: it can't go live yet, or it's live but
    // shoppers can't buy it (out everywhere) or it lacks something required.
    // Missing description or brand alone doesn't count; those are tips.
    case "attention":
      return (!r.is_live && !r.can_go_live) || (r.is_live && (r.available_total === 0 || r.missing_required.length > 0))
    case "out_of_stock": return r.available_total === 0
    case "discounted": return r.discounted
    case "no_photo": return r.missing_required.includes("photo")
    case "no_category": return r.missing_required.includes("category")
    case "no_description": return r.missing_recommended.includes("description")
    default: return true
  }
}

const VIEWS: ProductOverviewView[] = ["all", "live", "not_live", "ready", "attention", "out_of_stock", "discounted", "no_photo", "no_category", "no_description"]

export function overviewHealth(rows: ProductSummary[]): ProductOverviewHealth {
  const views = Object.fromEntries(VIEWS.map((v) => [v, rows.filter((r) => inView(r, v)).length])) as Record<ProductOverviewView, number>
  return {
    total: rows.length,
    live: views.live,
    not_live: views.not_live,
    ready: views.ready,
    need_photo: views.no_photo,
    need_photo_not_live: rows.filter((r) => !r.is_live && r.missing_required.includes("photo")).length,
    out_of_stock: views.out_of_stock,
    out_of_stock_live: rows.filter((r) => r.is_live && r.available_total === 0).length,
    views,
  }
}

export type OverviewFilter = {
  view?: ProductOverviewView
  q?: string
  brand_id?: string
  category_id?: string
  source?: "synced" | "manual"
  sort?: ProductOverviewSort
}

export function filterOverview(rows: ProductSummary[], f: OverviewFilter): ProductSummary[] {
  const q = (f.q ?? "").trim().toLowerCase()
  const score = (r: ProductSummary) => 7 - r.missing_required.length - r.missing_recommended.length
  const sorters: Record<ProductOverviewSort, (a: ProductSummary, b: ProductSummary) => number> = {
    best: (a, b) => b.sold_30d - a.sold_30d || a.title.localeCompare(b.title),
    low_stock: (a, b) => a.available_total - b.available_total || a.title.localeCompare(b.title),
    ready: (a, b) => score(b) - score(a) || a.title.localeCompare(b.title),
    name: (a, b) => a.title.localeCompare(b.title),
    updated: (a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""),
  }
  return rows
    .filter((r) => inView(r, f.view ?? "all"))
    .filter((r) => !q || [r.title, ...r.skus, r.brand?.name ?? ""].join(" ").toLowerCase().includes(q))
    .filter((r) => !f.brand_id || (f.brand_id === "none" ? !r.brand : r.brand?.id === f.brand_id))
    .filter((r) => !f.category_id || (f.category_id === "none" ? !r.categories.length : r.categories.some((c) => c.id === f.category_id)))
    .filter((r) => !f.source || (f.source === "synced") === r.is_synced)
    .sort(sorters[f.sort ?? "best"])
}

