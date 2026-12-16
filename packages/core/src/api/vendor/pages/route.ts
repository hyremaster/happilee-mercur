import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { StorefrontNavModuleService } from "../../../modules/storefront-nav"

/**
 * The vendor's storefront pages, each with its number of sections. `home` is
 * always listed first, so a new store has a page to start building.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const navService = req.scope.resolve<StorefrontNavModuleService>(
    MercurModules.STOREFRONT_NAV
  )
  const pages = await navService.listSellerPages(req.seller_context!.seller_id)

  res.json({ pages })
}
