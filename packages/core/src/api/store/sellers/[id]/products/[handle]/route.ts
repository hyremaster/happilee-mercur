import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
  QueryContext,
} from "@medusajs/framework/utils"

import { listSellerBranchIds } from "../../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { applyPublicCategoryHandlesToProducts } from "../../../../../../workflows/marketplace-profile/utils/store-category-handles"
import {
  applyStoreHandles,
  productIdsForStoreHandle,
} from "../../../../../../workflows/marketplace-profile/utils/store-product-handles"
import { resolveSaleRules } from "../../../../../../workflows/sale-rules/utils/sale-rules"
import { assertOpenSeller } from "../../open-seller"
import {
  normalizeProductAttributes,
  RawAttributeValueRow,
  resolvePdpContent,
} from "../pdp-content"
import { resolveVariantAvailability } from "../variant-availability"

/**
 * GET /store/sellers/:id/products/:handle
 *
 * Single-call Product Details Page (PDP) endpoint for an OPEN seller.
 * Looks up a published product owned by this seller by its store-scoped
 * `handle` (with exact `product.id` fallback) and returns:
 * - Core fields (`title`, `subtitle`, `description`, `handle`, `origin_country`, `thumbnail`, `images`)
 * - Active `brand` projection (`null` if inactive/unassigned)
 * - `categories` (with `parent_category` for breadcrumbs) and `tags` (badges)
 * - `options` and `variants` with `prices`, `calculated_price`, and branch-scoped `availability`
 * - `sale_rules` (return policy & min/max order quantities)
 * - Normalized `attributes` and sanitized `pdp_content` (`how_to_use`, `safety_info`, `benefits`, `pack_size`, `manufacturer`, `min_shelf_life_months`, `details`)
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const { id: sellerId, handle } = req.params
  await assertOpenSeller(req.scope, sellerId)

  const rawQuery = req.query as Record<string, unknown>
  const rawLocation = rawQuery.location_id
  const locationId =
    typeof rawLocation === "string" && rawLocation.trim()
      ? rawLocation.trim()
      : null
  if (
    locationId &&
    !(await listSellerBranchIds(req.scope, sellerId)).includes(locationId)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This branch isn't part of this store."
    )
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // Confirm seller ownership via product_seller and resolve by store handle or ID fallback.
  const handleMatchedIds = await productIdsForStoreHandle(
    req.scope,
    sellerId,
    handle
  )
  const candidateIds = handleMatchedIds.length ? handleMatchedIds : [handle]

  const { data: ownershipLinks } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: sellerId, product_id: candidateIds },
  })
  const ownedIds = (ownershipLinks as { product_id: string }[]).map(
    (l) => l.product_id
  )

  if (!ownedIds.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product '${handle}' was not found.`
    )
  }

  const currencyCode =
    typeof rawQuery.currency_code === "string" && rawQuery.currency_code.trim()
      ? rawQuery.currency_code.trim().toLowerCase()
      : "inr"
  const regionId =
    typeof rawQuery.region_id === "string" && rawQuery.region_id.trim()
      ? rawQuery.region_id.trim()
      : undefined
  const pricingContext = QueryContext({
    currency_code: currencyCode,
    ...(regionId ? { region_id: regionId } : {}),
  })

  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "subtitle",
      "description",
      "handle",
      "status",
      "origin_country",
      "thumbnail",
      "images.*",
      "options.*",
      "options.values.*",
      "variants.*",
      "variants.prices.*",
      "variants.calculated_price.*",
      "variants.options.*",
      "variants.variant_availability.is_available",
      "variants.variant_availability.unavailable_until",
      "brand.id",
      "brand.name",
      "brand.handle",
      "brand.logo_url",
      "brand.is_active",
      "categories.id",
      "categories.name",
      "categories.handle",
      "categories.parent_category_id",
      "categories.parent_category.id",
      "categories.parent_category.name",
      "categories.parent_category.handle",
      "tags.id",
      "tags.value",
      "attribute_values.id",
      "attribute_values.value",
      "attribute_values.attribute.id",
      "attribute_values.attribute.name",
      "attribute_values.attribute.handle",
      "attribute_values.attribute.is_filterable",
      "metadata",
      "collection_id",
      "type_id",
      "created_at",
      "updated_at",
    ],
    filters: {
      id: ownedIds,
      status: ProductStatus.PUBLISHED,
    },
    context: {
      variants: {
        calculated_price: pricingContext,
      },
    },
  })

  const rawProduct = products[0] as
    | ({
        id: string
        subtitle?: string | null
        variants?: { id: string; [key: string]: unknown }[] | null
        metadata?: Record<string, unknown> | null
        attribute_values?: RawAttributeValueRow[] | null
        brand?: {
          id: string
          name: string
          handle: string
          logo_url: string | null
          is_active?: boolean
        } | null
        sale_rules?: unknown
        attributes?: unknown
        pdp_content?: unknown
      } & Record<string, unknown>)
    | undefined

  if (!rawProduct) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product '${handle}' was not found.`
    )
  }

  await applyStoreHandles(req.scope, [rawProduct])
  applyPublicCategoryHandlesToProducts(sellerId, [
    rawProduct as {
      categories?: Array<{
        handle?: string | null
        parent_category?: { handle?: string | null } | null
      }> | null
    },
  ])
  await resolveVariantAvailability(
    query,
    [rawProduct],
    req.publishable_key_context?.sales_channel_ids ?? [],
    { locationId, inventory: req.scope.resolve(Modules.INVENTORY), container: req.scope }
  )

  const attributes = normalizeProductAttributes(rawProduct.attribute_values)
  rawProduct.attributes = attributes
  rawProduct.pdp_content = resolvePdpContent(rawProduct.metadata, {
    subtitle: rawProduct.subtitle,
    attributes,
  })
  rawProduct.sale_rules = resolveSaleRules(rawProduct.metadata).effective
  delete rawProduct.metadata
  delete rawProduct.attribute_values

  if (rawProduct.brand && rawProduct.brand.is_active === false) {
    rawProduct.brand = null
  } else if (rawProduct.brand) {
    rawProduct.brand = {
      id: rawProduct.brand.id,
      name: rawProduct.brand.name,
      handle: rawProduct.brand.handle,
      logo_url: rawProduct.brand.logo_url ?? null,
    }
  }

  res.json({ product: rawProduct })
}
