import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules, SellerStatus } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../../../modules/search"
import { listSellerBranchIds } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { expandSellerCategoryIds } from "../../../../../../workflows/storefront-nav"
import { fallbackSearchProducts } from "./fallback"
import type { StoreSearchProductsBodyType } from "./validators"

export const POST = async (
  req: MedusaStoreRequest<StoreSearchProductsBodyType>,
  res: MedusaResponse
) => {
  const { id: sellerId } = req.params
  const query = req.scope.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  // Confirm seller exists and is OPEN (mirrors GET /store/sellers/:id/products).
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

  const body = req.validatedBody
  const locationId = body.location_id ?? null
  if (locationId) {
    const branchIds = await listSellerBranchIds(req.scope, sellerId)
    if (!branchIds.includes(locationId)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This branch isn't part of this store."
      )
    }
  }

  if (
    body.filters?.price_min !== undefined &&
    body.filters?.price_max !== undefined &&
    body.filters.price_min > body.filters.price_max
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "price_min cannot be greater than price_max."
    )
  }

  // Expand parent categories into descendants so category browsing includes subcategories.
  const expandedCategoryIds = body.filters?.category_ids?.length
    ? await expandSellerCategoryIds(req.scope, sellerId, body.filters.category_ids)
    : undefined

  const searchInput = {
    seller_id: sellerId,
    query: body.query,
    page: body.page,
    limit: body.limit,
    location_id: locationId,
    sort: body.sort,
    facet_query: body.facet_query,
    filters: body.filters
      ? {
          ...body.filters,
          ...(expandedCategoryIds ? { category_ids: expandedCategoryIds } : {}),
        }
      : undefined,
  }

  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)

  // Count first-page searches for this store's own analytics (never blocks the response).
  const logQuery = (found: number) => {
    const q = (body.query ?? "").trim()
    if (q && q !== "*" && (body.page ?? 1) === 1) {
      search.recordSearchQuery(sellerId, q, found).catch((e: unknown) => {
        logger.debug?.(`[search] query log failed: ${String(e)}`)
      })
    }
  }

  const respondWithFallback = async () => {
    res.setHeader("X-Search-Fallback", "postgres")
    res.setHeader("X-Search-Degraded", "1")
    const fallback = await fallbackSearchProducts(req.scope, searchInput)
    logQuery(fallback.count)
    return res.json(fallback)
  }

  if (!search.isEnabled()) {
    return respondWithFallback()
  }

  try {
    const result = await search.searchProducts(searchInput)
    logQuery(result.count)
    return res.json(result)
  } catch (err) {
    logger.warn(
      `Typesense search failed for seller ${sellerId}, falling back to Postgres: ${err instanceof Error ? err.message : String(err)}`
    )
    return respondWithFallback()
  }
}
