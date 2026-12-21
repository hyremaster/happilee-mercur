import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import {
  setVariantAvailabilityWorkflow,
  setVariantBranchAvailabilityWorkflow,
} from "../../../../../../../workflows/variant-availability"
import { allowedLocationIds } from "../../../../../../utils/vendor-access/branch-scope"
import { resolveAvailabilityBranches, validateSellerProduct } from "../../../../helpers"
import { VendorSetVariantAvailabilityType } from "../../../../validators"

// POST /vendor/products/:id/variants/:variant_id/availability — mark a variant
// available / unavailable for sale, independent of its inventory: store-wide,
// or only at the branches in `location_ids` (required for branch-limited staff).
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetVariantAvailabilityType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const { id: productId, variant_id: variantId } = req.params

  await validateSellerProduct(req.scope, sellerId, productId)

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [variant],
  } = await query.graph({
    entity: "variant",
    fields: ["id"],
    filters: { id: variantId, product_id: productId },
  })

  if (!variant) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Variant with id: ${variantId} was not found`
    )
  }

  const locationIds = await resolveAvailabilityBranches(
    req.scope,
    sellerId,
    allowedLocationIds(req),
    req.validatedBody.location_ids
  )
  if (locationIds) {
    const isAvailable = req.validatedBody.is_available
    const until = isAvailable ? null : req.validatedBody.unavailable_until ?? null
    await setVariantBranchAvailabilityWorkflow(req.scope).run({
      input: {
        product_ids: [productId],
        variant_ids: [variantId],
        location_ids: locationIds,
        is_available: isAvailable,
        unavailable_until: until,
        changed_by: req.auth_context.actor_id,
      },
    })
    return res.status(200).json({
      variant_id: variantId,
      branches: locationIds.map((locationId) => ({
        location_id: locationId,
        is_available: isAvailable,
        unavailable_until: until,
      })),
    })
  }

  const { result } = await setVariantAvailabilityWorkflow(req.scope).run({
    input: {
      variant_id: variantId,
      is_available: req.validatedBody.is_available,
      unavailable_until: req.validatedBody.unavailable_until ?? null,
    },
  })

  res.status(200).json({ variant_availability: result })
}
