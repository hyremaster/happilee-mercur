import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { isBranchOffActive } from "../../../../../modules/variant-availability/utils/branch-availability"
import { isVariantAvailable } from "../../../../../modules/variant-availability/utils/is-variant-available"
import type VariantAvailabilityModuleService from "../../../../../modules/variant-availability/service"
import {
  setVariantBranchAvailabilityWorkflow,
  setVariantsAvailabilityWorkflow,
} from "../../../../../workflows/variant-availability"
import { allowedLocationIds } from "../../../../utils/vendor-access/branch-scope"
import { listVisibleBranches, resolveAvailabilityBranches, validateSellerProduct } from "../../helpers"
import { VendorSetProductAvailabilityType } from "../../validators"

type VariantRow = {
  id: string
  title: string | null
  sku: string | null
  variant_availability?: { is_available?: boolean | null; unavailable_until?: Date | string | null } | null
}

const productVariants = async (req: AuthenticatedMedusaRequest, productId: string) => {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id", "title", "sku", "variant_availability.is_available", "variant_availability.unavailable_until"],
    filters: { product_id: productId },
  })
  return data as VariantRow[]
}

/**
 * GET /vendor/products/:id/availability
 * Each variant's store-wide state and its state at every branch this member
 * may see. A variant sells at a branch only when both are on (and it has
 * stock there).
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const sellerId = req.seller_context!.seller_id
  const productId = req.params.id
  await validateSellerProduct(req.scope, sellerId, productId)

  const [variants, branches] = await Promise.all([
    productVariants(req, productId),
    listVisibleBranches(req.scope, sellerId, allowedLocationIds(req)),
  ])
  const rows = variants.length && branches.length
    ? await req.scope
        .resolve<VariantAvailabilityModuleService>(MercurModules.VARIANT_AVAILABILITY)
        .listVariantLocationAvailabilities(
          { variant_id: variants.map((v) => v.id), stock_location_id: branches.map((b) => b.id) },
          { take: null }
        )
    : []
  const now = new Date()
  const off = new Map(
    rows.filter((row) => isBranchOffActive(row, now)).map((row) => [`${row.variant_id}:${row.stock_location_id}`, row])
  )

  res.json({
    product_id: productId,
    variants: variants.map((variant) => ({
      variant_id: variant.id,
      title: variant.title,
      sku: variant.sku,
      is_available: isVariantAvailable(variant.variant_availability, now),
      unavailable_until: variant.variant_availability?.is_available === false
        ? variant.variant_availability.unavailable_until ?? null
        : null,
      branches: branches.map((branch) => {
        const row = off.get(`${variant.id}:${branch.id}`)
        return {
          location_id: branch.id,
          name: branch.name,
          is_available: !row,
          unavailable_until: row?.unavailable_until ?? null,
        }
      }),
    })),
  })
}

/**
 * POST /vendor/products/:id/availability
 * Mark all of a product's variants (or the listed ones) available or
 * unavailable for sale, independent of stock: store-wide, or only at the
 * branches in `location_ids`. Branch-limited staff must name their branches.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetProductAvailabilityType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const productId = req.params.id
  await validateSellerProduct(req.scope, sellerId, productId)

  const productVariantIds = (await productVariants(req, productId)).map((v) => v.id)
  const wanted = req.validatedBody.variant_ids
  if (wanted) {
    const unknown = wanted.filter((id) => !productVariantIds.includes(id))
    if (unknown.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Variants not found on this product: ${unknown.join(", ")}`
      )
    }
  }
  const variantIds = wanted ?? productVariantIds
  const locationIds = await resolveAvailabilityBranches(
    req.scope,
    sellerId,
    allowedLocationIds(req),
    req.validatedBody.location_ids
  )
  if (!variantIds.length) {
    return res.json({ product_id: productId, location_ids: locationIds, variants: [] })
  }

  const isAvailable = req.validatedBody.is_available
  const until = isAvailable ? null : req.validatedBody.unavailable_until ?? null

  if (locationIds) {
    await setVariantBranchAvailabilityWorkflow(req.scope).run({
      input: {
        product_ids: [productId],
        variant_ids: variantIds,
        location_ids: locationIds,
        is_available: isAvailable,
        unavailable_until: until,
        changed_by: req.auth_context.actor_id,
      },
    })
    return res.json({
      product_id: productId,
      location_ids: locationIds,
      variants: variantIds.map((variantId) => ({
        variant_id: variantId,
        branches: locationIds.map((locationId) => ({
          location_id: locationId,
          is_available: isAvailable,
          unavailable_until: until,
        })),
      })),
    })
  }

  const { result } = await setVariantsAvailabilityWorkflow(req.scope).run({
    input: {
      variant_ids: variantIds,
      is_available: isAvailable,
      unavailable_until: until,
    },
  })
  res.json({ product_id: productId, location_ids: null, variants: result })
}
