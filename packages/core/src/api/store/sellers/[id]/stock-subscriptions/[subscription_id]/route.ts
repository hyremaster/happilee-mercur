import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import { assertOpenSeller } from "../../open-seller"

/**
 * DELETE /store/sellers/:id/stock-subscriptions/:subscription_id
 *
 * Cancels an active back-in-stock subscription owned by the signed-in customer.
 */
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id: sellerId, subscription_id: subscriptionId } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const customerId = req.auth_context?.actor_id
  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to cancel a back-in-stock subscription."
    )
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const [sub] = await service.listStockSubscriptions(
    { id: subscriptionId, seller_id: sellerId, customer_id: customerId },
    { take: 1 }
  )

  if (!sub) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Stock subscription '${subscriptionId}' was not found.`
    )
  }

  await service.updateStockSubscriptions({
    id: sub.id,
    status: "cancelled",
  })

  res.json({ id: sub.id, status: "cancelled", deleted: true })
}
