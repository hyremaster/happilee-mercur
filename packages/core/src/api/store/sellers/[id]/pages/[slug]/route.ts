import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { listSellerBranchIds } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { resolveStorefrontPage } from "../../../../../../workflows/storefront-nav"
import { assertOpenSeller } from "../../open-seller"

type AuthenticatedStoreRequest = MedusaStoreRequest & {
  auth_context?: { actor_id?: string; actor_type?: string }
}

/**
 * GET /store/sellers/:id/pages/:slug
 *
 * Returns ordered, schedule-filtered dynamic sections for a storefront page
 * (e.g. `home`, `category:beauty`).
 *
 * Query params:
 * - `hydrate` (`true` default | `false`): when `true`, returns a single-call
 *   response with batched product/branch availability hydration; when `false`,
 *   returns layout + ready-to-call `query` descriptors for lazy product rails.
 * - `location_id`: routed branch for per-branch stock availability.
 */
export const GET = async (
  req: AuthenticatedStoreRequest,
  res: MedusaResponse
) => {
  const { id: sellerId, slug } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const rawLocation = (req.query as Record<string, unknown>).location_id
  const locationId =
    typeof rawLocation === "string" && rawLocation.trim()
      ? rawLocation.trim()
      : null
  if (
    locationId &&
    !(await listSellerBranchIds(req.scope, sellerId)).includes(locationId)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This branch isn't part of this store."
    )
  }

  const rawHydrate = (req.query as Record<string, unknown>).hydrate
  const hydrate = rawHydrate !== "false" && rawHydrate !== false

  const customerId =
    req.auth_context?.actor_type === "customer"
      ? (req.auth_context.actor_id ?? null)
      : null

  const page = await resolveStorefrontPage(req.scope, sellerId, slug, {
    locationId,
    salesChannelIds: req.publishable_key_context?.sales_channel_ids ?? [],
    hydrate,
    customerId,
  })

  res.json(page)
}
