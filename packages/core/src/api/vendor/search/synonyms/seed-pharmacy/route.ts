import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../modules/search"
import { requestSellerReindex } from "../../helpers"

export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const seeded = await search.seedDefaultPharmacySynonyms(sellerId)
  const reindexQueued =
    seeded > 0
      ? await requestSellerReindex(req.scope, sellerId)
          .then(() => true)
          .catch(() => false)
      : false
  res.json({ seeded, reindex_queued: reindexQueued })
}
