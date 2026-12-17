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

/** A description shorter than this doesn't count as one. */
export const MIN_DESCRIPTION_LENGTH = 40
const DAY_MS = 24 * 60 * 60 * 1000

type ProductRow = {
  id: string
  title: string | null
  handle: string | null
  status: string
  thumbnail: string | null
  description: string | null
  updated_at: string | Date | null
  metadata: Record<string, unknown> | null
  images?: { id: string }[] | null
  categories?: { id: string; name: string | null; attributes?: { id: string; name: string | null; is_required: boolean | null }[] | null }[] | null
  variants?: { id: string; sku: string | null; inventory_items?: { inventory_item_id: string }[] | null }[] | null
  brand?: { id: string; name: string | null } | null
  attribute_values?: { value: string | null; attribute?: { id: string } | null }[] | null
}

type OrderRow = {
  id: string
  created_at: string | Date
  status: string
  items?: { product_id: string | null; unit_price: number | string | null; quantity?: number | string | null; detail?: { quantity: number | string | null } | null }[] | null
}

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

/** Units sold and sales per product, from the store's orders in the last 60 days. */
async function salesByProduct(
  container: MedusaContainer,
  sellerId: string,
  now: Date
): Promise<Map<string, { sold: number; prev: number; revenue: number }>> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const out = new Map<string, { sold: number; prev: number; revenue: number }>()
  const { data: links } = await query.graph({ entity: "order_seller", fields: ["order_id"], filters: { seller_id: sellerId } })
  const orderIds = (links as { order_id: string }[]).map((l) => l.order_id)
  if (!orderIds.length) return out
  const since = new Date(now.getTime() - 60 * DAY_MS)
  const split = now.getTime() - 30 * DAY_MS
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "created_at", "status", "items.product_id", "items.unit_price", "items.quantity", "items.detail.quantity"],
    filters: { id: orderIds, created_at: { $gte: since } },
  })
  for (const o of data as OrderRow[]) {
    if (o.status === "canceled" || o.status === "draft") continue
    const recent = new Date(o.created_at).getTime() >= split
    for (const it of o.items ?? []) {
      if (!it.product_id) continue
      const q = num(it.detail?.quantity ?? it.quantity)
      const cur = out.get(it.product_id) ?? { sold: 0, prev: 0, revenue: 0 }
      if (recent) {
        cur.sold += q
        cur.revenue += q * num(it.unit_price)
      } else {
        cur.prev += q
      }
      out.set(it.product_id, cur)
    }
  }
  return out
}

/**
 * Everything the Products workspace shows about each product: readiness to go
 * on the store, price, stock per branch and recent sales.
 */
export async function buildProductOverview(
  container: MedusaContainer,
  sellerId: string,
  options: { product_ids?: string[]; now?: Date } = {}
): Promise<ProductOverviewRow[]> {
  const now = options.now ?? new Date()
  const ids = options.product_ids ?? (await sellerProductIds(container, sellerId))
  if (!ids.length) return []
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const [{ data: productData }, pricing, branches, sales] = await Promise.all([
    query.graph({
      entity: "product",
      fields: [
        "id", "title", "handle", "status", "thumbnail", "description", "updated_at", "metadata",
        "images.id",
        "categories.id", "categories.name", "categories.attributes.id", "categories.attributes.name", "categories.attributes.is_required",
        "variants.id", "variants.sku", "variants.inventory_items.inventory_item_id",
        "brand.id", "brand.name",
        "attribute_values.value", "attribute_values.attribute.id",
      ],
      filters: { id: ids },
    }),
    loadVariantPricing(container, sellerId, { product_ids: ids }, { now }),
    listBranchRoutingStates(container, sellerId),
    salesByProduct(container, sellerId, now),
  ])
  const products = productData as unknown as ProductRow[]

  const itemIds = [...new Set(products.flatMap((p) => (p.variants ?? []).flatMap((v) => (v.inventory_items ?? []).map((i) => i.inventory_item_id))))]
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

  return products.map((p): ProductOverviewRow => {
    const variants = p.variants ?? []
    const prices = priceByProduct.get(p.id) ?? []
    const mrps = prices.map((v) => v.mrp).filter((x): x is number => x !== null && x > 0)
    const pays = prices.map((v) => v.effective_price).filter((x): x is number => x !== null && x > 0)
    const mrp = mrps.length ? Math.min(...mrps) : null
    const price = pays.length ? Math.min(...pays) : null

    const stock: ProductBranchStock[] = branches.map((b) => {
      let stocked = 0
      let reserved = 0
      for (const v of variants) {
        for (const i of v.inventory_items ?? []) {
          const l = levels.get(`${i.inventory_item_id}:${b.id}`)
          if (l) {
            stocked += l.stocked
            reserved += l.reserved
          }
        }
      }
      return { location_id: b.id, name: b.name, stocked, reserved, available: Math.max(stocked - reserved, 0) }
    })
    const availableTotal = stock.reduce((a, s) => a + s.available, 0)

    const filled = new Set(
      (p.attribute_values ?? []).filter((v) => v.attribute?.id && (v.value ?? "").trim() !== "").map((v) => v.attribute!.id)
    )
    const requiredAttrs = new Map<string, string>()
    for (const c of p.categories ?? []) {
      for (const a of c.attributes ?? []) if (a.is_required) requiredAttrs.set(a.id, a.name ?? a.id)
    }
    const missingAttributes = [...requiredAttrs].filter(([id]) => !filled.has(id)).map(([id, name]) => ({ id, name }))

    const imageCount = (p.images ?? []).length || (p.thumbnail ? 1 : 0)
    const descriptionLength = (p.description ?? "").trim().length
    const missingRequired: ProductRequiredCheck[] = []
    if (!imageCount) missingRequired.push("photo")
    if (!(p.categories ?? []).length) missingRequired.push("category")
    if (!variants.length || mrps.length < prices.length || !mrps.length) missingRequired.push("price")
    if (missingAttributes.length) missingRequired.push("attributes")
    const missingRecommended: ProductRecommendedCheck[] = []
    if (availableTotal === 0) missingRecommended.push("stock")
    if (descriptionLength < MIN_DESCRIPTION_LENGTH) missingRecommended.push("description")
    if (!p.brand) missingRecommended.push("brand")

    const s = sales.get(p.id)
    const updated = p.updated_at ? new Date(p.updated_at).toISOString() : null
    return {
      id: p.id,
      title: p.title ?? "",
      handle: p.handle ?? "",
      status: p.status,
      is_live: p.status === "published",
      thumbnail: p.thumbnail ?? null,
      image_count: imageCount,
      description_length: descriptionLength,
      brand: p.brand ? { id: p.brand.id, name: p.brand.name ?? "" } : null,
      categories: (p.categories ?? []).map((c) => ({ id: c.id, name: c.name ?? "" })),
      skus: variants.map((v) => v.sku).filter((x): x is string => !!x),
      variant_count: variants.length,
      is_synced: !!(p.metadata && typeof p.metadata === "object" && "integration" in p.metadata && p.metadata.integration),
      currency_code: pricing.currency_code,
      mrp,
      price,
      discount_pct: Math.max(0, ...prices.map((v) => v.discount_pct)),
      on_sale: prices.some((v) => !!v.public_sale),
      stock,
      available_total: availableTotal,
      sold_30d: s?.sold ?? 0,
      sold_prev_30d: s?.prev ?? 0,
      revenue_30d: Math.round((s?.revenue ?? 0) * 100) / 100,
      missing_required: missingRequired,
      missing_recommended: missingRecommended,
      missing_attributes: missingAttributes,
      can_go_live: missingRequired.length === 0,
      updated_at: updated,
    }
  })
}

const LOW_STOCK = 3

export function inView(r: ProductOverviewRow, view: ProductOverviewView): boolean {
  switch (view) {
    case "live": return r.is_live
    case "not_live": return !r.is_live
    case "ready": return !r.is_live && r.can_go_live
    case "attention":
      return (!r.is_live && !r.can_go_live) || (r.is_live && (r.available_total === 0 || r.missing_required.length > 0)) ||
        r.missing_recommended.some((m) => m !== "stock")
    case "out_of_stock": return r.available_total === 0
    case "discounted": return r.on_sale || r.discount_pct > 0
    case "no_photo": return r.missing_required.includes("photo")
    case "no_category": return r.missing_required.includes("category")
    case "no_description": return r.missing_recommended.includes("description")
    default: return true
  }
}

const VIEWS: ProductOverviewView[] = ["all", "live", "not_live", "ready", "attention", "out_of_stock", "discounted", "no_photo", "no_category", "no_description"]

export function overviewHealth(rows: ProductOverviewRow[]): ProductOverviewHealth {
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

export function filterOverview(rows: ProductOverviewRow[], f: OverviewFilter): ProductOverviewRow[] {
  const q = (f.q ?? "").trim().toLowerCase()
  const score = (r: ProductOverviewRow) => 7 - r.missing_required.length - r.missing_recommended.length
  const sorters: Record<ProductOverviewSort, (a: ProductOverviewRow, b: ProductOverviewRow) => number> = {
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

export const isLowStock = (s: ProductBranchStock) => s.available > 0 && s.available <= LOW_STOCK
