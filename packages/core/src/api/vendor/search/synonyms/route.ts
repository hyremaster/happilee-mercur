import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"
import {
  MAX_SYNONYMS_PER_STORE,
  requestSellerReindex,
  toStringList,
  withConflictAsHttp,
} from "../helpers"
import type { VendorUpsertSearchSynonymType } from "../validators"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const rows = await search.listSearchSynonyms(
    { seller_id: sellerId },
    { take: null, order: { synonym_key: "ASC" } }
  )
  const synonyms = rows.map((r) => ({ ...r, terms: toStringList(r.terms) }))
  res.json({ synonyms, count: synonyms.length })
}

/**
 * Create or update a synonym (keyed by `synonym_key`). Synonyms are applied
 * when the store's products are indexed, so a background store re-index is
 * queued; the change shows in search once it finishes.
 */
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
  if (!existing) {
    const [, count] = await search.listAndCountSearchSynonyms({ seller_id: sellerId }, { take: 1 })
    if (count >= MAX_SYNONYMS_PER_STORE) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `A store can have at most ${MAX_SYNONYMS_PER_STORE} synonyms.`
      )
    }
  }

  const record = await withConflictAsHttp(
    () =>
      existing
        ? search.updateSearchSynonyms({
            id: existing.id,
            root: body.root ?? null,
            terms: { values: body.terms },
            is_active: body.is_active,
          })
        : search.createSearchSynonyms({
            seller_id: sellerId,
            synonym_key: body.synonym_key,
            root: body.root ?? null,
            terms: { values: body.terms },
            is_active: body.is_active,
          }),
    "This synonym"
  )

  const reindexQueued = await requestSellerReindex(req.scope, sellerId)
    .then(() => true)
    .catch(() => false)
  res.status(existing ? 200 : 201).json({
    synonym: { ...record, terms: toStringList(record.terms) },
    reindex_queued: reindexQueued,
  })
}
