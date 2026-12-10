import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"
import { MAX_OVERRIDES_PER_STORE, toStringList, withConflictAsHttp } from "../helpers"
import type { VendorUpsertSearchOverrideType } from "../validators"

const toDto = (row: Record<string, unknown>) => {
  const { filter_by: _legacyFilter, ...rest } = row
  return {
    ...rest,
    pinned_product_ids: toStringList(row.pinned_product_ids),
    hidden_product_ids: toStringList(row.hidden_product_ids),
  }
}

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const rows = await search.listSearchOverrides(
    { seller_id: sellerId },
    { take: null, order: { name: "ASC" } }
  )
  const overrides = rows.map((r) => toDto(r as unknown as Record<string, unknown>))
  res.json({ overrides, count: overrides.length })
}

/** Create or update a pin/hide rule (keyed by `name`). Applies within ~30 seconds. */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertSearchOverrideType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const query = req.scope.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const body = req.validatedBody

  // Only the store's own products can be pinned or hidden.
  const requested = [...new Set([...body.pinned_product_ids, ...body.hidden_product_ids])]
  const { data: owned } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: sellerId, product_id: requested },
  })
  const ownedIds = new Set((owned as unknown as { product_id: string }[]).map((r) => r.product_id))
  const foreign = requested.filter((id) => !ownedIds.has(id))
  if (foreign.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `These products are not in your store: ${foreign.join(", ")}`
    )
  }

  const [existing] = await search.listSearchOverrides(
    { seller_id: sellerId, name: body.name },
    { take: 1 }
  )
  if (!existing) {
    const [, count] = await search.listAndCountSearchOverrides({ seller_id: sellerId }, { take: 1 })
    if (count >= MAX_OVERRIDES_PER_STORE) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `A store can have at most ${MAX_OVERRIDES_PER_STORE} pin/hide rules.`
      )
    }
  }

  const fields = {
    query: body.query,
    match_type: body.match_type,
    pinned_product_ids: { values: body.pinned_product_ids },
    hidden_product_ids: { values: body.hidden_product_ids },
    filter_by: null,
    is_active: body.is_active,
  }
  const record = await withConflictAsHttp(
    () =>
      existing
        ? search.updateSearchOverrides({ id: existing.id, ...fields })
        : search.createSearchOverrides({ seller_id: sellerId, name: body.name, ...fields }),
    "This rule"
  )

  search.invalidateSellerRules(sellerId)
  res
    .status(existing ? 200 : 201)
    .json({ override: toDto(record as unknown as Record<string, unknown>) })
}
