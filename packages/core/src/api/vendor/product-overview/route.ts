import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { VendorProductOverviewResponse } from "@mercurjs/types"

import { enrichSummaries, filterOverview, loadProductSummaries, overviewHealth } from "../../../workflows/product-overview"
import { summaryCache } from "../../../workflows/product-overview/utils/summary-cache"
import type { VendorProductOverviewParamsType } from "./validators"

// GET /vendor/product-overview: the store's products with what each needs to
// go on the store, price, stock per branch and 30-day sales, plus counts.
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorProductOverviewParamsType>,
  res: MedusaResponse<VendorProductOverviewResponse>
) => {
  const params = req.validatedQuery as VendorProductOverviewParamsType
  const sellerId = req.seller_context!.seller_id
  // Summaries cover the whole catalogue and are kept briefly; prices and stock per branch are read now, only for this page.
  const rows = await summaryCache.get(sellerId, () => loadProductSummaries(req.scope, sellerId))
  const filtered = filterOverview(rows, params)
  const page = await enrichSummaries(req.scope, sellerId, filtered.slice(params.offset, params.offset + params.limit))
  const brands = new Map<string, string>()
  const categories = new Map<string, string>()
  for (const r of rows) {
    if (r.brand) brands.set(r.brand.id, r.brand.name)
    for (const c of r.categories) categories.set(c.id, c.name)
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  res.json({
    rows: page,
    count: filtered.length,
    offset: params.offset,
    limit: params.limit,
    health: overviewHealth(rows),
    brands: [...brands].map(([id, name]) => ({ id, name })).sort(byName),
    categories: [...categories].map(([id, name]) => ({ id, name })).sort(byName),
    has_sync: rows.some((r) => r.is_synced),
  })
}
