import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules, SellerStatus } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import { findServingBranches } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { StoreServiceabilityNotifyType } from "./validators"

/** About 100 m: enough to see a neighbourhood, not a house. */
const round3 = (value: number | undefined) => (value === undefined ? null : Math.round(value * 1000) / 1000)

const IST_OFFSET_MS = 330 * 60 * 1000

/** Midnight in India, the store's day for counting a customer once. */
const startOfIndianDay = (now: Date) => {
  const local = new Date(now.getTime() + IST_OFFSET_MS)
  local.setUTCHours(0, 0, 0, 0)
  return new Date(local.getTime() - IST_OFFSET_MS)
}

/**
 * POST /store/sellers/:id/serviceability/notify { postal_code, latitude?, longitude? }
 *
 * "Notify me when you deliver here" (FR-SVC-003, FR-ZONE-003): records a
 * pincode the store doesn't serve, for the store's demand list. Nothing is
 * recorded when the store already delivers there. A signed-in customer counts
 * once per pincode per day.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<StoreServiceabilityNotifyType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  const { data: sellers } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "seller",
    fields: ["id"],
    filters: { id: sellerId, status: SellerStatus.OPEN },
  })
  if (!sellers.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Seller with id: ${sellerId} was not found or is not available`
    )
  }

  const { postal_code, latitude, longitude } = req.validatedBody
  const postalCode = postal_code.toUpperCase()

  let deliverable = false
  try {
    deliverable = (
      await findServingBranches(req.scope, sellerId, {
        postal_code: postalCode,
        ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
      })
    ).deliverable
  } catch (e) {
    // Area Sense down: keep the request rather than lose it.
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Serviceability check failed while recording a delivery request: ${(e as Error).message}`)
  }
  if (deliverable) {
    res.json({ recorded: false, deliverable: true })
    return
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
  const customerId = req.auth_context?.actor_id || null
  const already =
    customerId &&
    (
      await service.listServiceabilityRequests(
        {
          seller_id: sellerId,
          customer_id: customerId,
          postal_code: postalCode,
          created_at: { $gte: startOfIndianDay(new Date()) },
        },
        { take: 1 }
      )
    ).length > 0

  if (!already) {
    await service.createServiceabilityRequests({
      seller_id: sellerId,
      postal_code: postalCode,
      latitude: round3(latitude),
      longitude: round3(longitude),
      customer_id: customerId,
    })
  }

  res.json({ recorded: true, deliverable: false })
}
