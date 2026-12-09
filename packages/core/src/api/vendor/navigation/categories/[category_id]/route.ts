import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { StorefrontNavModuleService } from "../../../../../modules/storefront-nav"
import {
  deleteCategoryMerchandisingWorkflow,
  upsertCategoryMerchandisingWorkflow,
} from "../../../../../workflows/storefront-nav"
import type { VendorUpsertCategoryMerchandisingType } from "../../validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const categoryId = req.params.category_id

  const navService = req.scope.resolve<StorefrontNavModuleService>(
    MercurModules.STOREFRONT_NAV
  )
  const config = await navService.findCategoryMerchandisingWithSections(
    sellerId,
    categoryId
  )

  res.json({ category_merchandising: config })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertCategoryMerchandisingType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const categoryId = req.params.category_id

  const { result } = await upsertCategoryMerchandisingWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      product_category_id: categoryId,
      ...req.validatedBody,
    },
  })

  res.json({ category_merchandising: result })
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const categoryId = req.params.category_id

  const { result } = await deleteCategoryMerchandisingWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      product_category_id: categoryId,
    },
  })

  res.json(result)
}
