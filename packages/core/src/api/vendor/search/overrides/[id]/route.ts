import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../modules/search"

export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const { id } = req.params
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)

  // Scoped to the caller's store: another store's id is simply not found.
  const [existing] = await search.listSearchOverrides({ id, seller_id: sellerId }, { take: 1 })
  if (!existing) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Override rule not found.")
  }

  await search.softDeleteSearchOverrides([existing.id])
  search.invalidateSellerRules(sellerId)
  res.json({ id: existing.id, deleted: true })
}
