import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import { MercurModules, SellerStatus } from "@mercurjs/types"

import { BrandModuleService } from "../../../../../modules/brand"
import {
  applyStoreHandles,
  productIdsForStoreHandle,
} from "../../../../../workflows/marketplace-profile/utils/store-product-handles"
import { listSellerBranchIds } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { resolveSaleRules } from "../../../../../workflows/sale-rules/utils/sale-rules"
import {
  expandSellerCategoryIds,
  listAttributesForSeller,
} from "../../../../../workflows/storefront-nav"
import { resolveVariantAvailability } from "./variant-availability"

/** `?x=a` or `?x[]=a&x[]=b` as a list of non-empty ids. */
const toIdList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (id): id is string => typeof id === "string" && id.length > 0
  )

export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const { id: seller_id } = req.params
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // Confirm seller exists and is OPEN.
  const now = new Date()
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "status"],
    filters: {
      id: seller_id,
      status: SellerStatus.OPEN,
      $and: [
        { $or: [{ closed_from: null }, { closed_from: { $gt: now } }] },
        { $or: [{ closed_to: null }, { closed_to: { $lt: now } }] },
      ],
    },
  })

  if (!sellers.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Seller with id: ${seller_id} was not found or is not available`
    )
  }

  // ?location_id= is the branch serving the customer (from the serviceability
  // check on their pincode); stock is then counted at that branch only.
  const rawLocation = (req.query as Record<string, unknown>).location_id
  const locationId = typeof rawLocation === "string" && rawLocation ? rawLocation : null
  if (locationId && !(await listSellerBranchIds(req.scope, seller_id)).includes(locationId)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This branch isn't part of this store.")
  }

  // Resolve product IDs linked to this seller via the product_seller join.
  const { data: productLinks } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id },
  })

  let productIds = productLinks.map(
    (l: { product_id: string }) => l.product_id
  )

  // ?handle= is the store-scoped handle (the same one shown to the vendor).
  const { handle } = req.query as Record<string, unknown>
  if (typeof handle === "string" && handle) {
    const matched = new Set(
      await productIdsForStoreHandle(req.scope, seller_id, handle)
    )
    productIds = productIds.filter((id) => matched.has(id))
  }

  if (!productIds.length) {
    return res.json({ products: [], count: 0, offset: 0, limit: 50 })
  }

  const {
    limit = 50,
    offset = 0,
    q,
    category_id,
    include_descendants,
    collection_id,
    tag_id,
    type_id,
    brand_id,
    brand_handle,
    attribute_possible_value_id,
    attribute,
  } = req.query as Record<string, unknown>

  // Brand filters (`?brand_id=` and/or `?brand_handle=`) scoped to this seller's active brands.
  const brandIdsQuery = toIdList(brand_id)
  const brandHandlesQuery = toIdList(brand_handle).map((h) => h.trim().toLowerCase())
  if (brandIdsQuery.length || brandHandlesQuery.length) {
    const brandService = req.scope.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    const activeSellerBrands = await brandService.listBrands(
      { seller_id, is_active: true },
      { take: null }
    )
    const brandIdSet = new Set(brandIdsQuery)
    const brandHandleSet = new Set(brandHandlesQuery)
    const matchedBrandIds = activeSellerBrands
      .filter((b) => {
        const matchesId = !brandIdSet.size || brandIdSet.has(b.id)
        const matchesHandle =
          !brandHandleSet.size || brandHandleSet.has(b.handle.toLowerCase())
        return matchesId && matchesHandle
      })
      .map((b) => b.id)

    if (!matchedBrandIds.length) {
      return res.json({
        products: [],
        count: 0,
        offset: Number(offset),
        limit: Number(limit),
      })
    }

    const { data: brandLinks } = await query.graph({
      entity: "product_brand",
      fields: ["product_id"],
      filters: { brand_id: matchedBrandIds },
    })
    const brandProductIds = new Set(
      (brandLinks as { product_id: string }[]).map((l) => l.product_id)
    )
    productIds = productIds.filter((id) => brandProductIds.has(id))
    if (!productIds.length) {
      return res.json({
        products: [],
        count: 0,
        offset: Number(offset),
        limit: Number(limit),
      })
    }
  }

  // Attribute / facet filters (`?attribute_possible_value_id=` and `?attribute[<handle>]=<slug_or_value>`).
  const possibleValueIdsQuery = toIdList(attribute_possible_value_id)
  const attributeMapQuery =
    attribute && typeof attribute === "object" && !Array.isArray(attribute)
      ? (attribute as Record<string, unknown>)
      : null

  if (possibleValueIdsQuery.length || (attributeMapQuery && Object.keys(attributeMapQuery).length)) {
    const sellerAttributes = await listAttributesForSeller(req.scope, seller_id)
    const attrFilterGroups: { attributeId: string; values: string[] }[] = []

    if (possibleValueIdsQuery.length) {
      const pvIdSet = new Set(possibleValueIdsQuery)
      const byAttr = new Map<string, string[]>()
      for (const attr of sellerAttributes) {
        for (const pv of attr.possible_values) {
          if (pvIdSet.has(pv.id)) {
            const arr = byAttr.get(attr.id) ?? []
            arr.push(pv.value)
            byAttr.set(attr.id, arr)
          }
        }
      }
      if (!byAttr.size) {
        return res.json({
          products: [],
          count: 0,
          offset: Number(offset),
          limit: Number(limit),
        })
      }
      for (const [attributeId, values] of byAttr.entries()) {
        attrFilterGroups.push({ attributeId, values })
      }
    }

    if (attributeMapQuery) {
      const attrByHandle = new Map(
        sellerAttributes.map((a) => [a.handle.toLowerCase(), a])
      )
      for (const [rawHandle, rawVals] of Object.entries(attributeMapQuery)) {
        const terms = toIdList(rawVals).map((t) => t.trim().toLowerCase())
        if (!terms.length) continue
        const attr = attrByHandle.get(rawHandle.trim().toLowerCase())
        if (!attr) {
          return res.json({
            products: [],
            count: 0,
            offset: Number(offset),
            limit: Number(limit),
          })
        }
        const termSet = new Set(terms)
        const matchedValues = attr.possible_values
          .filter(
            (pv) =>
              termSet.has(pv.handle.toLowerCase()) ||
              termSet.has(pv.value.toLowerCase()) ||
              termSet.has(pv.id.toLowerCase())
          )
          .map((pv) => pv.value)

        // Allow direct value match even if possible_values isn't populated.
        const valuesToMatch = matchedValues.length
          ? matchedValues
          : toIdList(rawVals)
        attrFilterGroups.push({
          attributeId: attr.id,
          values: valuesToMatch,
        })
      }
    }

    if (attrFilterGroups.length) {
      const groupMatchedProductSets = await Promise.all(
        attrFilterGroups.map(async (group) => {
          const { data: attrValues } = await query.graph({
            entity: "attribute_value",
            fields: ["id"],
            filters: {
              attribute_id: group.attributeId,
              value: group.values,
            },
          })
          const avIds = (attrValues as { id: string }[]).map((v) => v.id)
          if (!avIds.length) {
            return new Set<string>()
          }
          const { data: prodAttrLinks } = await query.graph({
            entity: "product_attribute_value",
            fields: ["product_id"],
            filters: { attribute_value_id: avIds },
          })
          return new Set(
            (prodAttrLinks as { product_id: string }[]).map((l) => l.product_id)
          )
        })
      )

      for (const matchedSet of groupMatchedProductSets) {
        productIds = productIds.filter((id) => matchedSet.has(id))
      }
      if (!productIds.length) {
        return res.json({
          products: [],
          count: 0,
          offset: Number(offset),
          limit: Number(limit),
        })
      }
    }
  }

  const filters: Record<string, unknown> = {
    id: productIds,
    status: ProductStatus.PUBLISHED,
  }
  if (q) filters.q = q
  // Categories and tags are relations, not product columns: filter through them.
  const rawCategoryIds = toIdList(category_id)
  if (rawCategoryIds.length) {
    const shouldExpandDescendants =
      include_descendants !== "false" && include_descendants !== false
    filters.categories = {
      id: shouldExpandDescendants
        ? await expandSellerCategoryIds(req.scope, seller_id, rawCategoryIds)
        : rawCategoryIds,
    }
  }
  const tagIds = toIdList(tag_id)
  if (tagIds.length) filters.tags = { id: tagIds }
  if (collection_id) filters.collection_id = collection_id
  if (type_id) filters.type_id = type_id

  const { data: products, metadata } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "description",
      "handle",
      "status",
      "thumbnail",
      "images.*",
      "options.*",
      "options.values.*",
      "variants.*",
      "variants.prices.*",
      "variants.options.*",
      "variants.variant_availability.is_available",
      "variants.variant_availability.unavailable_until",
      "brand.id",
      "brand.name",
      "brand.handle",
      "brand.logo_url",
      "brand.is_active",
      "metadata",
      "collection_id",
      "type_id",
      "created_at",
      "updated_at",
    ],
    filters,
    pagination: {
      skip: Number(offset),
      take: Number(limit),
    },
  })

  await applyStoreHandles(req.scope, products)

  await resolveVariantAvailability(
    query,
    products,
    req.publishable_key_context?.sales_channel_ids ?? [],
    { locationId, inventory: req.scope.resolve(Modules.INVENTORY) }
  )

  // Only the rules that apply: metadata also holds sync and store internals.
  // Hide inactive brands from storefront product payloads.
  for (const product of products as {
    metadata?: Record<string, unknown> | null
    sale_rules?: unknown
    brand?: {
      id: string
      name: string
      handle: string
      logo_url: string | null
      is_active?: boolean
    } | null
  }[]) {
    product.sale_rules = resolveSaleRules(product.metadata).effective
    delete product.metadata
    if (product.brand && product.brand.is_active === false) {
      product.brand = null
    } else if (product.brand) {
      product.brand = {
        id: product.brand.id,
        name: product.brand.name,
        handle: product.brand.handle,
        logo_url: product.brand.logo_url ?? null,
      }
    }
  }

  res.json({
    products,
    count: metadata?.count ?? products.length,
    offset: Number(offset),
    limit: Number(limit),
  })
}
