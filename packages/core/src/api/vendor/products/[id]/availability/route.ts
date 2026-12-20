import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { setVariantsAvailabilityWorkflow } from "../../../../../workflows/variant-availability"
import { validateSellerProduct } from "../../helpers"
import { VendorSetProductAvailabilityType } from "../../validators"

/**
 * POST /vendor/products/:id/availability
 * Mark all of a product's variants (or the listed ones) available or
 * unavailable for sale in one call, independent of stock.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetProductAvailabilityType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const productId = req.params.id
  await validateSellerProduct(req.scope, sellerId, productId)

  const { data: variants } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id"],
    filters: { product_id: productId },
  })
  const productVariantIds = (variants as { id: string }[]).map((v) => v.id)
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
  if (!variantIds.length) {
    return res.json({ product_id: productId, variants: [] })
  }

  const { result } = await setVariantsAvailabilityWorkflow(req.scope).run({
    input: {
      variant_ids: variantIds,
      is_available: req.validatedBody.is_available,
      unavailable_until: req.validatedBody.unavailable_until ?? null,
    },
  })
  res.json({ product_id: productId, variants: result })
}
