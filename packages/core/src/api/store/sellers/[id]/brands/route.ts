import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  ProductStatus,
} from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { BrandModuleService } from "../../../../../modules/brand"
import { expandSellerCategoryIds } from "../../../../../workflows/storefront-nav/utils/category-tree"
import { assertOpenSeller } from "../open-seller"

/**
 * GET /store/sellers/:id/brands
 *
 * Storefront listing of active brands for an OPEN seller.
 * Query params: `featured` (`true`/`false`), `category_id` (brands with >=1
 * published product in that category or its descendants), `q`, `limit`, `offset`.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id: sellerId } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const brandService = req.scope.resolve<BrandModuleService>(
    MercurModules.BRAND
  )

  const {
    featured,
    category_id,
    q,
    limit = 50,
    offset = 0,
  } = req.query as Record<string, unknown>

  const filters: Record<string, unknown> = {
    seller_id: sellerId,
    is_active: true,
  }
  if (featured === "true" || featured === true) filters.is_featured = true
  if (featured === "false" || featured === false) filters.is_featured = false

  let brands = await brandService.listBrands(filters, {
    take: null,
    order: { rank: "ASC", name: "ASC" },
  })

  if (typeof category_id === "string" && category_id.trim()) {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const expandedCategoryIds = await expandSellerCategoryIds(
      req.scope,
      sellerId,
      [category_id.trim()]
    )

    const { data: sellerProdLinks } = await query.graph({
      entity: "product_seller",
      fields: ["product_id"],
      filters: { seller_id: sellerId },
    })
    const sellerProductIds = (
      sellerProdLinks as { product_id: string }[]
    ).map((l) => l.product_id)

    if (!sellerProductIds.length || !expandedCategoryIds.length) {
      brands = []
    } else {
      const { data: catProducts } = await query.graph({
        entity: "product",
        fields: ["id", "brand.id"],
        filters: {
          id: sellerProductIds,
          status: ProductStatus.PUBLISHED,
          categories: { id: expandedCategoryIds },
        },
      })
      const activeBrandIds = new Set<string>()
      for (const p of catProducts as {
        id: string
        brand?: { id?: string } | null
      }[]) {
        if (p.brand?.id) {
          activeBrandIds.add(p.brand.id)
        }
      }
      brands = brands.filter((b) => activeBrandIds.has(b.id))
    }
  }

  const queryStr = typeof q === "string" ? q.trim().toLowerCase() : ""
  if (queryStr) {
    brands = brands.filter(
      (b) =>
        b.name.toLowerCase().includes(queryStr) ||
        b.handle.toLowerCase().includes(queryStr)
    )
  }

  const skip = Math.max(0, Number(offset) || 0)
  const take = Math.max(1, Math.min(200, Number(limit) || 50))
  const page = brands.slice(skip, skip + take)

  res.json({
    brands: page,
    count: brands.length,
    offset: skip,
    limit: take,
  })
}
