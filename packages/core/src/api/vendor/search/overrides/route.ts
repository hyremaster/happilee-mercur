import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"
import type { VendorUpsertSearchOverrideType } from "../validators"

const unwrapIds = (raw: unknown): string[] => {
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { values?: unknown }).values)
      ? (raw as { values: unknown[] }).values
      : []
  return arr.filter((v): v is string => typeof v === "string")
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const rows = await search.listSearchOverrides(
    { seller_id: sellerId },
    { take: null, order: { name: "ASC" } }
  )
  const overrides = rows.map((r) => ({
    ...r,
    pinned_product_ids: unwrapIds(r.pinned_product_ids),
    hidden_product_ids: unwrapIds(r.hidden_product_ids),
  }))
  res.json({ overrides, count: overrides.length })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertSearchOverrideType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const body = req.validatedBody

  const [existing] = await search.listSearchOverrides(
    { seller_id: sellerId, name: body.name },
    { take: 1 }
  )

  const record = existing
    ? await search.updateSearchOverrides({
        id: existing.id,
        query: body.query,
        match_type: body.match_type,
        pinned_product_ids: { values: body.pinned_product_ids },
        hidden_product_ids: { values: body.hidden_product_ids },
        filter_by: body.filter_by ?? null,
        is_active: body.is_active,
      })
    : await search.createSearchOverrides({
        seller_id: sellerId,
        name: body.name,
        query: body.query,
        match_type: body.match_type,
        pinned_product_ids: { values: body.pinned_product_ids },
        hidden_product_ids: { values: body.hidden_product_ids },
        filter_by: body.filter_by ?? null,
        is_active: body.is_active,
      })

  await search.syncSellerOverridesToEngine(sellerId).catch(() => undefined)
  res.status(existing ? 200 : 201).json({
    override: {
      ...record,
      pinned_product_ids: unwrapIds(record.pinned_product_ids),
      hidden_product_ids: unwrapIds(record.hidden_product_ids),
    },
  })
}
