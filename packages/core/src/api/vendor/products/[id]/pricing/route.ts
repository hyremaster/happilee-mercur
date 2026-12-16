import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { VendorProductPricingResponse } from "@mercurjs/types"

import {
  emitProductsChanged,
  loadVariantPricing,
  toVariantPricing,
  validatePricingChanges,
  writeProductPricing,
} from "../../../../../workflows/store-pricing"
import { validateSellerProduct } from "../../helpers"
import type { VendorSetProductPricingType } from "../../../sales/validators"

const respond = async (req: AuthenticatedMedusaRequest, productId: string): Promise<VendorProductPricingResponse> => {
  const loaded = await loadVariantPricing(req.scope, req.seller_context!.seller_id, { product_ids: [productId] })
  return { product_id: productId, currency_code: loaded.currency_code, variants: loaded.variants.map(toVariantPricing) }
}

// GET /vendor/products/:id/pricing: each variant's MRP, the store's selling
// price, the POS price, running sales, and what shoppers pay.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<VendorProductPricingResponse>) => {
  const productId = req.params.id
  await validateSellerProduct(req.scope, req.seller_context!.seller_id, productId)
  res.json(await respond(req, productId))
}

// POST /vendor/products/:id/pricing: set MRPs and selling prices.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetProductPricingType>,
  res: MedusaResponse<VendorProductPricingResponse>
) => {
  const productId = req.params.id
  const sellerId = req.seller_context!.seller_id
  await validateSellerProduct(req.scope, sellerId, productId)
  const loaded = await loadVariantPricing(req.scope, sellerId, { product_ids: [productId] })
  const errors = validatePricingChanges(loaded.variants, req.validatedBody.variants)
  if (errors.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, errors.map((e) => `${e.variant_id}: ${e.message}`).join(" "))
  }
  await writeProductPricing(req.scope, sellerId, loaded, req.validatedBody.variants)
  await emitProductsChanged(req.scope, [productId])
  res.json(await respond(req, productId))
}
