import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { StorefrontNavModuleService } from "../../../modules/storefront-nav"
import { resolveSellerNavigation } from "../../../workflows/storefront-nav"

/**
 * GET /vendor/navigation
 *
 * Returns both the raw per-category merchandising configs and the live
 * resolved navigation preview for the authenticated store.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const navService = req.scope.resolve<StorefrontNavModuleService>(
    MercurModules.STOREFRONT_NAV
  )

  const [configs, preview] = await Promise.all([
    navService.listSellerMerchandisingWithSections(sellerId),
    resolveSellerNavigation(req.scope, sellerId, { bypassCache: true }),
  ])

  res.json({
    configs,
    navigation: preview,
  })
}
