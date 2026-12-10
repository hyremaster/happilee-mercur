import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules, SellerStatus } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../../modules/search"
import type { StoreRecordSearchPickType } from "./validators"

/**
 * Count a search pick toward the store's trending searches. Always answers
 * 202: a pick that can't be counted (search off, product not matched) is
 * simply dropped, and the storefront never waits on this.
 */
export const POST = async (
  req: MedusaRequest<StoreRecordSearchPickType>,
  res: MedusaResponse
) => {
  const { id: sellerId } = req.params
  const query = req.scope.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const now = new Date()
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id"],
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

  const body = req.validatedBody
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  let recorded = false
  try {
    const result = await search.recordSearchPick({
      seller_id: sellerId,
      session_id: body.session_id,
      query: body.query,
      product_id: body.product_id,
      action: body.action,
    })
    recorded = result.recorded
  } catch (err) {
    logger.warn(
      `[search] pick not recorded for seller ${sellerId}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
  res.status(202).json({ recorded })
}
