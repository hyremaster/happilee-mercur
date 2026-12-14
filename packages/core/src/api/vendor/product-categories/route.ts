import { createProductCategoriesWorkflow } from "@medusajs/medusa/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { Link } from "@medusajs/framework/modules-sdk"
import { HttpTypes } from "@mercurjs/types"
import { MercurModules } from "@mercurjs/types"

import {
  toInternalCategoryHandle,
  toPublicCategoryHandle,
} from "../../../workflows/marketplace-profile/utils/store-category-handles"
import { VendorCreateProductCategoryBodyType } from "./validators"

function presentVendorCategory<
  T extends {
    handle?: string | null
    category_children?: Array<{ handle?: string | null }> | null
    parent_category?: { handle?: string | null } | null
  },
>(sellerId: string, cat: T): T {
  return {
    ...cat,
    ...(cat.handle
      ? { handle: toPublicCategoryHandle(sellerId, cat.handle) }
      : {}),
    ...(Array.isArray(cat.category_children)
      ? {
          category_children: cat.category_children.map((c) => ({
            ...c,
            ...(c.handle
              ? { handle: toPublicCategoryHandle(sellerId, c.handle) }
              : {}),
          })),
        }
      : {}),
    ...(cat.parent_category?.handle
      ? {
          parent_category: {
            ...cat.parent_category,
            handle: toPublicCategoryHandle(sellerId, cat.parent_category.handle),
          },
        }
      : {}),
  }
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.VendorProductCategoryListResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data: product_categories, metadata } = await query.graph({
    entity: "product_category",
    fields: req.queryConfig.fields,
    filters: req.filterableFields,
    pagination: req.queryConfig.pagination,
  })

  const sellerId = req.seller_context!.seller_id
  res.json({
    product_categories: (product_categories as Array<Record<string, unknown>>).map(
      (cat) => presentVendorCategory(sellerId, cat)
    ) as unknown as HttpTypes.VendorProductCategoryListResponse["product_categories"],
    count: metadata?.count ?? 0,
    offset: metadata?.skip ?? 0,
    limit: metadata?.take ?? 0,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateProductCategoryBodyType>,
  res: MedusaResponse<HttpTypes.VendorProductCategoryResponse>
) => {
  const sellerId = req.seller_context!.seller_id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const link: Link = req.scope.resolve(ContainerRegistrationKeys.LINK)

  const categoryInput = {
    ...req.validatedBody,
    handle: toInternalCategoryHandle(
      sellerId,
      req.validatedBody.handle,
      req.validatedBody.name
    ),
  }

  const { result } = await createProductCategoriesWorkflow(req.scope).run({
    input: { product_categories: [categoryInput] },
  })

  const createdCategory = result[0]

  await link.create([
    {
      [Modules.PRODUCT]: { product_category_id: createdCategory.id },
      [MercurModules.SELLER]: { seller_id: sellerId },
    },
  ])

  const {
    data: [product_category],
  } = await query.graph({
    entity: "product_category",
    fields: req.queryConfig.fields,
    filters: { id: createdCategory.id },
  })

  res.status(201).json({
    product_category: presentVendorCategory(
      sellerId,
      product_category as Record<string, unknown>
    ) as unknown as HttpTypes.VendorProductCategoryResponse["product_category"],
  })
}
