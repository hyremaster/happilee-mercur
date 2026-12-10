import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { claimCooldown, REINDEX_COOLDOWN_SECONDS, requestSellerReindex } from "../helpers"

/**
 * Queue a background rebuild of the store's search documents. Limited to
 * once every 5 minutes per store; returns 202 straight away.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const allowed = await claimCooldown(
    req.scope,
    `search:reindex-request:${sellerId}`,
    REINDEX_COOLDOWN_SECONDS
  )
  if (!allowed) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A search rebuild was requested in the last 5 minutes. Try again later."
    )
  }
  await requestSellerReindex(req.scope, sellerId)
  res.status(202).json({ queued: true })
}
