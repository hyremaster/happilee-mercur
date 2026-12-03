import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import { SellerStatus } from "@mercurjs/types"

import {
  applyStoreHandles,
  productIdsForStoreHandle,
} from "../../../../../workflows/marketplace-profile/utils/store-product-handles"
import { listSellerBranchIds } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { resolveSaleRules } from "../../../../../workflows/sale-rules/utils/sale-rules"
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
    collection_id,
    tag_id,
    type_id,
  } = req.query as Record<string, unknown>

  const filters: Record<string, unknown> = {
    id: productIds,
    status: ProductStatus.PUBLISHED,
  }
  if (q) filters.q = q
  // Categories and tags are relations, not product columns: filter through them.
  const categoryIds = toIdList(category_id)
  if (categoryIds.length) filters.categories = { id: categoryIds }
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
  for (const product of products as { metadata?: Record<string, unknown> | null; sale_rules?: unknown }[]) {
    product.sale_rules = resolveSaleRules(product.metadata).effective
    delete product.metadata
  }

  res.json({
    products,
    count: metadata?.count ?? products.length,
    offset: Number(offset),
    limit: Number(limit),
  })
}
