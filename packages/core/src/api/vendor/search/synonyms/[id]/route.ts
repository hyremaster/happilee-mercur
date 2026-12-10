import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../modules/search"

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const { id } = req.params
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)

  const [existing] = await search.listSearchSynonyms(
    { id, seller_id: sellerId },
    { take: 1 }
  )
  if (!existing) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Synonym rule not found.")
  }

  await search.softDeleteSearchSynonyms([existing.id])
  await search.deleteSynonymFromEngine(sellerId, existing.synonym_key).catch(() => undefined)

  res.json({ id: existing.id, deleted: true })
}
