import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../modules/search"
import { cleanTrendingLabel, trendingTermKey } from "../../../../../modules/search/utils/trending"
import { MAX_TRENDING_TERMS_PER_STORE, withConflictAsHttp } from "../../helpers"
import type { VendorUpsertTrendingTermType } from "../../validators"

/**
 * Pin or hide a trending term (keyed by its folded text). Saving a term that
 * already exists switches its mode. Shows on the storefront right away.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertTrendingTermType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const label = cleanTrendingLabel(req.validatedBody.label)
  const termKey = trendingTermKey(label)
  if (termKey.length < 2) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A trending term needs at least two letters or digits."
    )
  }
  const mode = req.validatedBody.mode

  const terms = await search.listSearchTrendingTerms({ seller_id: sellerId }, { take: null })
  const existing = terms.find((t) => t.term_key === termKey)
  if (!existing && terms.length >= MAX_TRENDING_TERMS_PER_STORE) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `A store can have at most ${MAX_TRENDING_TERMS_PER_STORE} pinned or hidden trending terms.`
    )
  }
  const nextRank =
    terms.filter((t) => t.mode === mode).reduce((max, t) => Math.max(max, t.rank), -1) + 1
  const rank = existing && existing.mode === mode ? existing.rank : nextRank

  const term = await withConflictAsHttp(
    () =>
      existing
        ? search.updateSearchTrendingTerms({ id: existing.id, label, mode, rank })
        : search.createSearchTrendingTerms({
            seller_id: sellerId,
            label,
            term_key: termKey,
            mode,
            rank,
          }),
    "This term"
  )
  search.invalidateSellerTrending(sellerId)
  res.status(existing ? 200 : 201).json({ term })
}
