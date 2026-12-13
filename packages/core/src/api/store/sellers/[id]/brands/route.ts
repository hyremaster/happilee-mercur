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
 * By default returns only brands that have at least one published product for
 * the seller (plus featured brands when not scoped to a category), preventing
 * draft-only catalog brands from crowding out live brands on the storefront.
 * Query params: `featured` (`true`/`false`), `category_id` (brands with >=1
 * published product in that category or its descendants), `include_empty`
 * (`true` to include active brands with no published products), `q`, `limit`,
 * `offset`.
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
    include_empty,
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

  const hasCategoryFilter =
    typeof category_id === "string" && category_id.trim().length > 0
  const includeEmpty = include_empty === "true" || include_empty === true

  if (brands.length > 0 && (hasCategoryFilter || !includeEmpty)) {
    const knex = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any

    if (hasCategoryFilter) {
      const expandedCategoryIds = await expandSellerCategoryIds(
        req.scope,
        sellerId,
        [(category_id as string).trim()]
      )

      if (!expandedCategoryIds.length) {
        brands = []
      } else {
        const rows: { brand_id: string }[] = await knex(
          "product_product_brand_brand as pb"
        )
          .distinct("pb.brand_id")
          .join("product as p", "p.id", "pb.product_id")
          .join(
            "product_product_seller_seller as ps",
            "ps.product_id",
            "p.id"
          )
          .join("product_category_product as pcp", "pcp.product_id", "p.id")
          .whereNull("pb.deleted_at")
          .whereNull("p.deleted_at")
          .whereNull("ps.deleted_at")
          .where("p.status", ProductStatus.PUBLISHED)
          .where("ps.seller_id", sellerId)
          .whereIn("pcp.product_category_id", expandedCategoryIds)

        const activeBrandIds = new Set(rows.map((r) => r.brand_id))
        brands = brands.filter((b) => activeBrandIds.has(b.id))
      }
    } else {
      const rows: { brand_id: string }[] = await knex(
        "product_product_brand_brand as pb"
      )
        .distinct("pb.brand_id")
        .join("product as p", "p.id", "pb.product_id")
        .join("product_product_seller_seller as ps", "ps.product_id", "p.id")
        .whereNull("pb.deleted_at")
        .whereNull("p.deleted_at")
        .whereNull("ps.deleted_at")
        .where("p.status", ProductStatus.PUBLISHED)
        .where("ps.seller_id", sellerId)

      const publishedBrandIds = new Set(rows.map((r) => r.brand_id))
      brands = brands.filter(
        (b) => publishedBrandIds.has(b.id) || b.is_featured === true
      )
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
