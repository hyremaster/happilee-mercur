import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { HttpTypes } from "@mercurjs/types"

import { createSellerPriceListsWorkflow } from "../../../workflows/price-list"
import { listSystemManagedPriceListIds } from "../../../workflows/store-pricing"
import { transformPriceList } from "./helpers"
import { VendorCreatePriceListType } from "./validators"

/**
 * Price lists the store's pricing manages by itself (POS sync, product selling
 * prices) are left out unless `include_system=true`, so they can't be opened
 * and changed by mistake; the count matches.
 */
const withoutSystemManaged = async (req: AuthenticatedMedusaRequest): Promise<Record<string, unknown>> => {
  const filters = { ...(req.filterableFields as Record<string, unknown>) }
  const { include_system: includeSystem, ...rest } = filters
  if (includeSystem === true || includeSystem === "true") return rest
  const system = await listSystemManagedPriceListIds(req.scope, req.seller_context!.seller_id)
  if (!system.length) return rest
  const id = rest.id
  const ids = Array.isArray(id) ? id : typeof id === "string" ? [id] : id && typeof id === "object" && Array.isArray((id as { $in?: unknown }).$in) ? ((id as { $in: string[] }).$in) : null
  if (ids) return { ...rest, id: ids.filter((x) => typeof x === "string" && !system.includes(x)) }
  return { ...rest, id: { $nin: system } }
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.VendorPriceListListResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const filters = await withoutSystemManaged(req)

  const { data: priceLists, metadata } = await query.graph({
    entity: "price_list",
    fields: req.queryConfig.fields,
    filters,
    pagination: req.queryConfig.pagination,
  })

  res.json({
    price_lists: priceLists.map((priceList) => transformPriceList(priceList)),
    count: metadata?.count ?? 0,
    offset: metadata?.skip ?? 0,
    limit: metadata?.take ?? 0,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreatePriceListType>,
  res: MedusaResponse<HttpTypes.VendorPriceListResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const sellerId = req.seller_context!.seller_id

  const { result } = await createSellerPriceListsWorkflow(req.scope).run({
    input: {
      price_lists_data: [req.validatedBody],
      seller_id: sellerId,
    },
  })

  const {
    data: [priceList],
  } = await query.graph({
    entity: "price_list",
    fields: req.queryConfig.fields,
    filters: { id: result[0].id },
  })

  res.status(201).json({ price_list: transformPriceList(priceList) })
}
