import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  MercurModules,
  ResolvedStoreFeaturesResponse,
  resolveStoreFeatures,
} from "@mercurjs/types"

import MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { updateStoreFeatureOverridesWorkflow } from "../../../../../workflows/marketplace-profile"
import type { AdminUpdateSellerFeaturesType } from "../../validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<ResolvedStoreFeaturesResponse>
) => {
  const sellerId = req.params.id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id"],
    filters: { id: sellerId },
  })

  if (!sellers.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Seller with id: ${sellerId} was not found`
    )
  }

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

export const POST = async (
  req: AuthenticatedMedusaRequest<AdminUpdateSellerFeaturesType>,
  res: MedusaResponse<ResolvedStoreFeaturesResponse>
) => {
  const sellerId = req.params.id

  const { result } = await updateStoreFeatureOverridesWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      overrides: req.validatedBody.overrides,
    },
  })

  res.json(result)
}
