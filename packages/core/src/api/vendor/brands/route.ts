import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { BrandModuleService } from "../../../modules/brand"
import { createBrandWorkflow } from "../../../workflows/brand"
import type { VendorCreateBrandType } from "./validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const brandService = req.scope.resolve<BrandModuleService>(
    MercurModules.BRAND
  )

  const { q, is_active, is_featured, limit = 50, offset = 0 } = req.query as Record<
    string,
    unknown
  >

  const filters: Record<string, unknown> = { seller_id: sellerId }
  if (is_active === "true" || is_active === true) filters.is_active = true
  if (is_active === "false" || is_active === false) filters.is_active = false
  if (is_featured === "true" || is_featured === true) filters.is_featured = true
  if (is_featured === "false" || is_featured === false)
    filters.is_featured = false

  const allBrands = await brandService.listBrands(filters, {
    take: null,
    order: { rank: "ASC", name: "ASC" },
  })

  const queryStr = typeof q === "string" ? q.trim().toLowerCase() : ""
  const filtered = queryStr
    ? allBrands.filter(
        (b) =>
          b.name.toLowerCase().includes(queryStr) ||
          b.handle.toLowerCase().includes(queryStr)
      )
    : allBrands

  const skip = Math.max(0, Number(offset) || 0)
  const take = Math.max(1, Math.min(200, Number(limit) || 50))
  const page = filtered.slice(skip, skip + take)

  res.json({
    brands: page,
    count: filtered.length,
    offset: skip,
    limit: take,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateBrandType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id

  const { result: brand } = await createBrandWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      ...req.validatedBody,
    },
  })

  res.status(201).json({ brand })
}
