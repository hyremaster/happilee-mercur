import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules, SellerStatus } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../../modules/search"
import { listSellerBranchIds } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { fallbackSuggest } from "../search/fallback"

export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const { id: sellerId } = req.params
  const query = req.scope.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const now = new Date()
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "status"],
    filters: {
      id: sellerId,
      status: SellerStatus.OPEN,
      $and: [
        { $or: [{ closed_from: null }, { closed_from: { $gt: now } }] },
        { $or: [{ closed_to: null }, { closed_to: { $lt: now } }] },
      ],
    },
  })

  if (!sellers.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Seller with id: ${sellerId} was not found or is not available`
    )
  }

  const rawQuery = req.query as Record<string, unknown>
  const q = typeof rawQuery.q === "string" ? rawQuery.q.trim().slice(0, 120) : ""
  const locationId =
    typeof rawQuery.location_id === "string" && rawQuery.location_id.trim()
      ? rawQuery.location_id.trim().slice(0, 100)
      : null

  if (locationId) {
    const branchIds = await listSellerBranchIds(req.scope, sellerId)
    if (!branchIds.includes(locationId)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This branch isn't part of this store."
      )
    }
  }

  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  if (!search.isEnabled()) {
    res.setHeader("X-Search-Fallback", "postgres")
    res.setHeader("X-Search-Degraded", "1")
    const fallback = await fallbackSuggest(req.scope, sellerId, q, locationId)
    return res.json(fallback)
  }

  try {
    const result = await search.suggest(sellerId, q, locationId)
    return res.json(result)
  } catch (err) {
    logger.warn(
      `Typesense suggest failed for seller ${sellerId}, falling back to Postgres: ${err instanceof Error ? err.message : String(err)}`
    )
    res.setHeader("X-Search-Fallback", "postgres")
    res.setHeader("X-Search-Degraded", "1")
    const fallback = await fallbackSuggest(req.scope, sellerId, q, locationId)
    return res.json(fallback)
  }
}
