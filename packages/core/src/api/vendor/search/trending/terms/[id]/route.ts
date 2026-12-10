import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../../modules/search"
import {
  cleanTrendingLabel,
  trendingTermKey,
} from "../../../../../../modules/search/utils/trending"
import { withConflictAsHttp } from "../../../helpers"
import type { VendorUpdateTrendingTermType } from "../../../validators"

async function findOwnTerm(req: AuthenticatedMedusaRequest, search: SearchModuleService) {
  const sellerId = req.seller_context!.seller_id
  // Scoped to the caller's store: another store's id is simply not found.
  const [term] = await search.listSearchTrendingTerms(
    { id: req.params.id, seller_id: sellerId },
    { take: 1 }
  )
  if (!term) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Trending term not found.")
  }
  return term
}

/** Rename, re-order (`rank`) or switch a pinned/hidden term. */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateTrendingTermType>,
  res: MedusaResponse
) => {
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const term = await findOwnTerm(req, search)
  const body = req.validatedBody
  const update: { id: string; label?: string; term_key?: string; mode?: "pinned" | "hidden"; rank?: number } = {
    id: term.id,
  }
  if (body.label !== undefined) {
    const label = cleanTrendingLabel(body.label)
    const termKey = trendingTermKey(label)
    if (termKey.length < 2) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "A trending term needs at least two letters or digits."
      )
    }
    update.label = label
    update.term_key = termKey
  }
  if (body.mode !== undefined) {
    update.mode = body.mode
  }
  if (body.rank !== undefined) {
    update.rank = body.rank
  }
  const updated = await withConflictAsHttp(
    () => search.updateSearchTrendingTerms(update),
    "A term with this text"
  )
  search.invalidateSellerTrending(term.seller_id)
  res.json({ term: updated })
}

export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const term = await findOwnTerm(req, search)
  await search.softDeleteSearchTrendingTerms([term.id])
  search.invalidateSellerTrending(term.seller_id)
  res.json({ id: term.id, deleted: true })
}
