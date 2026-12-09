import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  MercurModules,
  ResolvedStoreFeaturesResponse,
  resolveStoreFeatures,
} from "@mercurjs/types"

import MarketplaceProfileModuleService from "../../../../modules/marketplace-profile/service"

/**
 * GET /vendor/stores/features
 *
 * Returns the resolved UI feature visibility flags for the active store,
 * combining industry defaults with any super-admin per-store overrides.
 * UI-only: backend endpoints are never blocked by these flags.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<ResolvedStoreFeaturesResponse>
) => {
  const sellerId = req.seller_context!.seller_id
  const profileService = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const [profile] = await profileService.listStoreProfiles(
    { seller_id: sellerId },
    { take: 1 }
  )

  const resolved = resolveStoreFeatures(
    profile?.industry,
    profile?.feature_overrides
  )

  res.json({
    seller_id: sellerId,
    ...resolved,
  })
}
