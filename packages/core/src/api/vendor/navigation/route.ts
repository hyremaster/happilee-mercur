import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { StorefrontNavModuleService } from "../../../modules/storefront-nav"
import { resolveSellerNavigation } from "../../../workflows/storefront-nav"
import { listEmptyTopCategoryIds } from "../../../workflows/storefront-nav/utils/category-tree"

/**
 * GET /vendor/navigation
 *
 * Returns both the raw per-category merchandising configs and the live
 * resolved navigation preview for the authenticated store, plus the top-level
 * categories with no published products (shown as a warning in the panel).
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const navService = req.scope.resolve<StorefrontNavModuleService>(
    MercurModules.STOREFRONT_NAV
  )

  const [configs, preview, emptyCategoryIds] = await Promise.all([
    navService.listSellerMerchandisingWithSections(sellerId),
    resolveSellerNavigation(req.scope, sellerId, { bypassCache: true }),
    listEmptyTopCategoryIds(req.scope, sellerId),
  ])

  res.json({
    configs,
    navigation: preview,
    empty_category_ids: emptyCategoryIds,
  })
}
