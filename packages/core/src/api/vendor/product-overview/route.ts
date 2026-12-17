import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { VendorProductOverviewResponse } from "@mercurjs/types"

import { buildProductOverview, filterOverview, overviewHealth } from "../../../workflows/product-overview"
import type { VendorProductOverviewParamsType } from "./validators"

// GET /vendor/product-overview: the store's products with what each needs to
// go on the store, price, stock per branch and 30-day sales, plus counts.
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorProductOverviewParamsType>,
  res: MedusaResponse<VendorProductOverviewResponse>
) => {
  const params = req.validatedQuery as VendorProductOverviewParamsType
  const rows = await buildProductOverview(req.scope, req.seller_context!.seller_id)
  const filtered = filterOverview(rows, params)
  const brands = new Map<string, string>()
  const categories = new Map<string, string>()
  for (const r of rows) {
    if (r.brand) brands.set(r.brand.id, r.brand.name)
    for (const c of r.categories) categories.set(c.id, c.name)
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  res.json({
    rows: filtered.slice(params.offset, params.offset + params.limit),
    count: filtered.length,
    offset: params.offset,
    limit: params.limit,
    health: overviewHealth(rows),
    brands: [...brands].map(([id, name]) => ({ id, name })).sort(byName),
    categories: [...categories].map(([id, name]) => ({ id, name })).sort(byName),
    has_sync: rows.some((r) => r.is_synced),
  })
}
