import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"
import { curationRuleApplies } from "../../../../modules/search/utils/text"
import { fallbackSearchProducts } from "../../../store/sellers/[id]/products/search/fallback"
import { toStringList } from "../helpers"
import type { VendorTrySearchQueryType } from "../validators"

type TryProduct = { id: string; title: string; thumbnail: string | null; pinned: boolean }

/**
 * Run a search on the vendor's own store, as shoppers get it now: pinned
 * products first, hidden ones left out (and listed apart so the vendor can
 * show them again). Not counted in the store's search analytics.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorTrySearchQueryType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const { q, limit } = req.validatedQuery as VendorTrySearchQueryType
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const rows = await search.listSearchOverrides(
    { seller_id: sellerId, is_active: true },
    { take: null, order: { created_at: "ASC" } }
  )
  const rules = rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      query: r.query,
      match_type: (r.match_type === "contains" ? "contains" : "exact") as "exact" | "contains",
      pinned_product_ids: toStringList(r.pinned_product_ids),
      hidden_product_ids: toStringList(r.hidden_product_ids),
    }))
    .filter((r) => curationRuleApplies(q, r))
  const pinnedIds = new Set(rules.flatMap((r) => r.pinned_product_ids))
  const hiddenIds = [...new Set(rules.flatMap((r) => r.hidden_product_ids))]

  const input = { seller_id: sellerId, query: q, page: 1, limit, location_id: null }
  let engine: "typesense" | "postgres_fallback" = "typesense"
  let found: { products: { id: string; title: string; thumbnail: string | null }[]; count: number }
  try {
    if (!search.isEnabled()) throw new Error("search engine not configured")
    found = await search.searchProducts(input)
  } catch (err) {
    logger.debug?.(`[search] vendor try fell back to Postgres: ${err instanceof Error ? err.message : String(err)}`)
    engine = "postgres_fallback"
    found = await fallbackSearchProducts(req.scope, input)
  }

  // Pinned products come first, in the order the rules list them (the search
  // engine does this itself; the Postgres fallback does not).
  const pinOrder = [...pinnedIds]
  const results: TryProduct[] = found.products
    .filter((p) => !hiddenIds.includes(p.id))
    .map((p) => ({ id: p.id, title: p.title, thumbnail: p.thumbnail ?? null, pinned: pinnedIds.has(p.id) }))
    .map((p, index) => ({ p, index }))
    .sort((a, b) => {
      const ra = a.p.pinned ? pinOrder.indexOf(a.p.id) : Number.MAX_SAFE_INTEGER
      const rb = b.p.pinned ? pinOrder.indexOf(b.p.id) : Number.MAX_SAFE_INTEGER
      return ra - rb || a.index - b.index
    })
    .map(({ p }) => p)

  let hidden: TryProduct[] = []
  if (hiddenIds.length) {
    const query = req.scope.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product",
      fields: ["id", "title", "thumbnail"],
      filters: { id: hiddenIds },
    })
    const byId = new Map((data as { id: string; title: string; thumbnail: string | null }[]).map((p) => [p.id, p]))
    hidden = hiddenIds.flatMap((id) => {
      const p = byId.get(id)
      return p ? [{ id: p.id, title: p.title, thumbnail: p.thumbnail ?? null, pinned: false }] : []
    })
  }

  res.json({ query: q, engine, count: results.length, results, hidden, rules })
}
