import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"

/**
 * The store's trending searches: what the storefront shows, the store's pins
 * and hides, and every automatic term with why it is or isn't shown.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  res.json(await search.getTrendingOverview(sellerId))
}
