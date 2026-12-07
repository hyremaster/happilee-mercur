import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { BrandModuleService } from "../../../../modules/brand"
import {
  deleteBrandWorkflow,
  updateBrandWorkflow,
} from "../../../../workflows/brand"
import type { VendorUpdateBrandType } from "../validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const brandId = req.params.id

  const brandService = req.scope.resolve<BrandModuleService>(
    MercurModules.BRAND
  )
  const [brand] = await brandService.listBrands(
    { id: brandId, seller_id: sellerId },
    { take: 1 }
  )

  if (!brand) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Brand with id '${brandId}' was not found.`
    )
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: linked } = await query.graph({
    entity: "product_brand",
    fields: ["product_id"],
    filters: { brand_id: brand.id },
  })

  res.json({
    brand: {
      ...brand,
      product_count: linked.length,
    },
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateBrandType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const brandId = req.params.id

  const { result: brand } = await updateBrandWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      id: brandId,
      ...req.validatedBody,
    },
  })

  res.json({ brand })
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const brandId = req.params.id

  const { result } = await deleteBrandWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      id: brandId,
    },
  })

  res.json(result)
}
