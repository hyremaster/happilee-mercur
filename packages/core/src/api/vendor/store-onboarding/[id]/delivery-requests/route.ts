import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"
import { z } from "zod"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { assertStoreOwnership } from "../../helpers"

const DeliveryRequestsQuery = z.object({
  days: z.coerce.number().int().min(1).max(365).default(90),
})

type Requested = {
  postal_code: string
  requests: number
  customers: number
  last_requested_at: string
}

/**
 * GET /vendor/store-onboarding/:id/delivery-requests?days=90
 *
 * Pincodes customers asked the store to deliver to (FR-ZONE-003), most
 * requested first: how many requests, how many distinct signed-in customers,
 * and when last.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.params.id
  await assertStoreOwnership(req, sellerId)

  const parsed = DeliveryRequestsQuery.safeParse(req.query)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose between 1 and 365 days.")
  }
  const { days } = parsed.data

  const rows = await req.scope
    .resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
    .listServiceabilityRequests(
      { seller_id: sellerId, created_at: { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) } },
      { select: ["postal_code", "customer_id", "created_at"], take: null }
    )

  const byPincode = new Map<string, { requests: number; customers: Set<string>; last: Date }>()
  for (const row of rows) {
    const entry = byPincode.get(row.postal_code) ?? { requests: 0, customers: new Set<string>(), last: new Date(0) }
    entry.requests++
    if (row.customer_id) {
      entry.customers.add(row.customer_id)
    }
    const at = new Date(row.created_at)
    if (at > entry.last) {
      entry.last = at
    }
    byPincode.set(row.postal_code, entry)
  }

  const requests: Requested[] = [...byPincode.entries()]
    .map(([postal_code, e]) => ({
      postal_code,
      requests: e.requests,
      customers: e.customers.size,
      last_requested_at: e.last.toISOString(),
    }))
    .sort((a, b) => b.requests - a.requests || b.last_requested_at.localeCompare(a.last_requested_at))
    .slice(0, 200)

  res.json({ requests, total_requests: rows.length, days })
}
