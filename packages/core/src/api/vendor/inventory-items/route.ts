import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { HttpTypes } from "@mercurjs/types"

import { createSellerInventoryItemsWorkflow } from "../../../workflows/inventory-item"
import { allowedLocationIds } from "../../utils/vendor-access/branch-scope"
import { limitTotalsToBranches, refetchInventoryItem } from "./helpers"
import { canPageInventoryDirectly, pageInventoryItemIds } from "./page-inventory-items"
import {
  VendorCreateInventoryItemType,
  VendorGetInventoryItemsParamsType,
} from "./validators"

const withId = (fields: string[]) => [...new Set(["id", ...fields])]

export const GET = async (
  req: AuthenticatedMedusaRequest<VendorGetInventoryItemsParamsType>,
  res: MedusaResponse<HttpTypes.VendorInventoryItemListResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { pagination } = req.queryConfig

  // Same check as the middleware, which otherwise limits the filters to the store's items.
  if (canPageInventoryDirectly(req.filterableFields, pagination?.order)) {
    const { ids, count } = await pageInventoryItemIds(
      req.scope,
      req.seller_context!.seller_id,
      req.filterableFields,
      pagination ?? {}
    )
    const { data } = ids.length
      ? await query.graph({
          entity: "inventory_item",
          fields: withId(req.queryConfig.fields),
          filters: { id: ids },
        })
      : { data: [] }
    const position = new Map(ids.map((id, index) => [id, index]))
    const items = [...data].sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0))

    return res.json({
      inventory_items: await limitTotalsToBranches(req.scope, items, allowedLocationIds(req)),
      count,
      offset: pagination?.skip ?? 0,
      limit: pagination?.take ?? 0,
    })
  }

  const { data: inventory_items, metadata } = await query.graph({
    entity: "inventory_item",
    fields: withId(req.queryConfig.fields),
    filters: req.filterableFields,
    pagination: req.queryConfig.pagination,
  })

  res.json({
    inventory_items: await limitTotalsToBranches(req.scope, inventory_items, allowedLocationIds(req)),
    count: metadata?.count ?? 0,
    offset: metadata?.skip ?? 0,
    limit: metadata?.take ?? 0,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateInventoryItemType>,
  res: MedusaResponse<HttpTypes.VendorInventoryItemResponse>
) => {
  const sellerId =  req.seller_context!.seller_id

  const { result } = await createSellerInventoryItemsWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      inventory_items: [req.validatedBody],
    },
  })

  const inventoryItem = await refetchInventoryItem(
    result[0].id,
    req.scope,
    req.queryConfig.fields
  )

  res.json({ inventory_item: inventoryItem })
}
