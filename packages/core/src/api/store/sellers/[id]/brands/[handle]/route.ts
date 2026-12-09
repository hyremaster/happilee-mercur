import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { BrandModuleService } from "../../../../../../modules/brand"
import { assertOpenSeller } from "../../open-seller"

/**
 * GET /store/sellers/:id/brands/:handle
 *
 * Looks up an active brand for an OPEN seller by handle (or id fallback).
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id: sellerId, handle } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const brandService = req.scope.resolve<BrandModuleService>(
    MercurModules.BRAND
  )

  let [brand] = await brandService.listBrands(
    {
      seller_id: sellerId,
      handle: handle.trim().toLowerCase(),
      is_active: true,
    },
    { take: 1 }
  )

  if (!brand) {
    ;[brand] = await brandService.listBrands(
      {
        seller_id: sellerId,
        id: handle,
        is_active: true,
      },
      { take: 1 }
    )
  }

  if (!brand) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Brand '${handle}' was not found.`
    )
  }

  res.json({ brand })
}
