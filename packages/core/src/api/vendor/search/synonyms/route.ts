import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"
import type { VendorUpsertSearchSynonymType } from "../validators"

const unwrapTerms = (raw: unknown): string[] => {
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
  const rows = await search.listSearchSynonyms(
    { seller_id: sellerId },
    { take: null, order: { synonym_key: "ASC" } }
  )
  const synonyms = rows.map((r) => ({ ...r, terms: unwrapTerms(r.terms) }))
  res.json({ synonyms, count: synonyms.length })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertSearchSynonymType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const body = req.validatedBody

  const [existing] = await search.listSearchSynonyms(
    { seller_id: sellerId, synonym_key: body.synonym_key },
    { take: 1 }
  )

  const record = existing
    ? await search.updateSearchSynonyms({
        id: existing.id,
        root: body.root ?? null,
        terms: { values: body.terms },
        is_active: body.is_active,
      })
    : await search.createSearchSynonyms({
        seller_id: sellerId,
        synonym_key: body.synonym_key,
        root: body.root ?? null,
        terms: { values: body.terms },
        is_active: body.is_active,
      })

  await search.syncSellerSynonymsToEngine(sellerId).catch(() => undefined)
  res.status(existing ? 200 : 201).json({
    synonym: { ...record, terms: unwrapTerms(record.terms) },
  })
}
