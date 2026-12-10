import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"
import type { VendorSearchAnalyticsQueryType } from "../validators"

/** The store's own search terms only (per-store query log). */
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorSearchAnalyticsQueryType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const { limit, days } = req.validatedQuery as VendorSearchAnalyticsQueryType
  res.json(await search.getAnalytics(sellerId, limit, days))
}
