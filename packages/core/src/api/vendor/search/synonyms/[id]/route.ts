import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../modules/search"
import { requestSellerReindex } from "../../helpers"

export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const { id } = req.params
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)

  // Scoped to the caller's store: another store's id is simply not found.
  const [existing] = await search.listSearchSynonyms({ id, seller_id: sellerId }, { take: 1 })
  if (!existing) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Synonym rule not found.")
  }

  await search.softDeleteSearchSynonyms([existing.id])
  const reindexQueued = await requestSellerReindex(req.scope, sellerId)
    .then(() => true)
    .catch(() => false)
  res.json({ id: existing.id, deleted: true, reindex_queued: reindexQueued })
}
