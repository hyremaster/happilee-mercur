import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type {
  VendorProductOverviewCountsResponse,
  VendorProductOverviewResponse,
  VendorProductOverviewRowsResponse,
} from "@mercurjs/types"

import {
  canPageDirectly,
  enrichSummaries,
  filterOverview,
  loadProductSummaries,
  overviewHealth,
  pageProductIds,
  type ProductSummary,
} from "../../../workflows/product-overview"
import { summaryCache } from "../../../workflows/product-overview/utils/summary-cache"
import { allowedLocationIds } from "../../utils/vendor-access/branch-scope"
import type { VendorProductOverviewParamsType } from "./validators"

const countsOf = (rows: ProductSummary[]): VendorProductOverviewCountsResponse => {
  const brands = new Map<string, string>()
  const categories = new Map<string, string>()
  for (const r of rows) {
    if (r.brand) brands.set(r.brand.id, r.brand.name)
    for (const c of r.categories) categories.set(c.id, c.name)
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  return {
    health: overviewHealth(rows),
    brands: [...brands].map(([id, name]) => ({ id, name })).sort(byName),
    categories: [...categories].map(([id, name]) => ({ id, name })).sort(byName),
    has_sync: rows.some((r) => r.is_synced),
  }
}

// GET /vendor/product-overview: the store's products with what each needs to
// go on the store, price, stock per branch and 30-day sales, plus counts.
// `part=rows` answers quickly where the page can be picked directly, so the
// Products page shows it first and asks for `part=counts` after.
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorProductOverviewParamsType>,
  res: MedusaResponse<VendorProductOverviewResponse | VendorProductOverviewRowsResponse | VendorProductOverviewCountsResponse>
) => {
  const params = req.validatedQuery as VendorProductOverviewParamsType
  const sellerId = req.seller_context!.seller_id
  const { offset, limit } = params
  const branch_ids = allowedLocationIds(req)
  // Summaries cover the whole catalogue and are kept briefly; prices and stock per branch are read now, only for this page.
  const allSummaries = () => summaryCache.get(sellerId, () => loadProductSummaries(req.scope, sellerId, undefined, branch_ids), branch_ids)

  if (params.part === "counts") {
    return res.json(countsOf(await allSummaries()))
  }

  if (params.part === "rows" && canPageDirectly(params)) {
    const { ids, count } = await pageProductIds(req.scope, sellerId, params, { offset, limit })
    const byId = new Map((await loadProductSummaries(req.scope, sellerId, ids, branch_ids)).map((r) => [r.id, r]))
    const page = ids.map((id) => byId.get(id)).filter((r): r is ProductSummary => !!r)
    return res.json({ rows: await enrichSummaries(req.scope, sellerId, page, { branch_ids }), count, offset, limit })
  }

  const all = await allSummaries()
  const filtered = filterOverview(all, params)
  const rows = await enrichSummaries(req.scope, sellerId, filtered.slice(offset, offset + limit), { branch_ids })
  const page = { rows, count: filtered.length, offset, limit }
  res.json(params.part === "rows" ? page : { ...page, ...countsOf(all) })
}
