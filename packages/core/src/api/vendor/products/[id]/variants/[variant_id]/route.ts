import {
  deleteProductVariantsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
  refetchEntity,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  remapKeysForVariant,
  remapVariantResponse,
} from "@medusajs/medusa/api/admin/products/helpers"
import { HttpTypes } from "@mercurjs/types"

import { validateSellerProduct } from "../../../helpers"
import { VendorUpdateProductVariantType } from "../../../validators"
import {
  captureVariantRenameSnapshot,
  syncVariantRenameInventoryTitle,
} from "../../../../../../workflows/inventory-item/utils/inventory-item-naming"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId =  req.seller_context!.seller_id

  await validateSellerProduct(req.scope, sellerId, req.params.id)

  const variant = await refetchEntity({
    entity: "variant",
    idOrFilter: { id: req.params.variant_id, product_id: req.params.id },
    scope: req.scope,
    fields: remapKeysForVariant(req.queryConfig.fields ?? []),
  })

  res.status(200).json({ variant: remapVariantResponse(variant) })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateProductVariantType>,
  res: MedusaResponse<HttpTypes.VendorProductResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const sellerId =  req.seller_context!.seller_id
  const { additional_data, ...update } = req.validatedBody

  await validateSellerProduct(req.scope, sellerId, req.params.id)

  const renameSnapshot =
    typeof update.title === "string" && update.title.trim()
      ? await captureVariantRenameSnapshot(req.scope, req.params.variant_id)
      : null

  await updateProductVariantsWorkflow(req.scope).run({
    input: {
      selector: { id: req.params.variant_id },
      update,
      additional_data: {
        ...additional_data,
        seller_id: sellerId,
      },
    },
  })

  if (renameSnapshot && typeof update.title === "string") {
    try {
      await syncVariantRenameInventoryTitle(
        req.scope,
        renameSnapshot,
        update.title
      )
    } catch {
      // Non-blocking: variant update itself succeeded.
    }
  }

  const {
    data: [product],
  } = await query.graph({
    entity: "product",
    fields: req.queryConfig.fields,
    filters: { id: req.params.id },
  })

  res.json({ product })
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.VendorDeleteResponse>
) => {
  const sellerId =  req.seller_context!.seller_id

  await validateSellerProduct(req.scope, sellerId, req.params.id)

  await deleteProductVariantsWorkflow(req.scope).run({
    input: { ids: [req.params.variant_id] },
  })

  res.json({
    id: req.params.variant_id,
    object: "product_variant",
    deleted: true,
  })
}
