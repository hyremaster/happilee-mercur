import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import type { ProductSaleRuleValues } from "@mercurjs/types"

import {
  readSaleRuleValues,
  resolveSaleRules,
  SALE_RULE_KEYS,
} from "../../../../../workflows/sale-rules/utils/sale-rules"
import { validateSellerProduct } from "../../helpers"
import { VendorSetProductSaleRulesType } from "../../validators"

const loadMetadata = async (req: AuthenticatedMedusaRequest, productId: string) => {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["metadata"],
    filters: { id: productId },
  })
  return ((data[0] as { metadata?: Record<string, unknown> | null } | undefined)?.metadata ?? {}) as Record<
    string,
    unknown
  >
}

// GET /vendor/products/:id/sale-rules: quantity limits and return terms, as
// synced from the store's catalogue provider, as overridden by the store, and
// what applies.
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const productId = req.params.id
  await validateSellerProduct(req.scope, req.seller_context!.seller_id, productId)
  res.json({ sale_rules: resolveSaleRules(await loadMetadata(req, productId)) })
}

// POST /vendor/products/:id/sale-rules: set or clear the store's overrides.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetProductSaleRulesType>,
  res: MedusaResponse
) => {
  const productId = req.params.id
  await validateSellerProduct(req.scope, req.seller_context!.seller_id, productId)

  const metadata = await loadMetadata(req, productId)
  const overrides: Record<string, unknown> = { ...readSaleRuleValues(metadata.sale_rules) }
  for (const key of SALE_RULE_KEYS) {
    const value = req.validatedBody[key]
    if (value === null) {
      delete overrides[key]
    } else if (value !== undefined) {
      overrides[key] = value
    }
  }

  // Medusa merges metadata on update, so a dropped key would survive: an
  // empty object is what clears the overrides.
  const next: Record<string, unknown> = { ...metadata, sale_rules: overrides as ProductSaleRuleValues }

  const { effective } = resolveSaleRules(next)
  if (effective.max_order_qty !== null && effective.min_order_qty !== null && effective.max_order_qty < effective.min_order_qty) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The maximum quantity can't be less than the minimum quantity (${effective.min_order_qty}).`
    )
  }

  await updateProductsWorkflow(req.scope).run({
    input: { products: [{ id: productId, metadata: next }] },
  })

  res.json({ sale_rules: resolveSaleRules(await loadMetadata(req, productId)) })
}
