import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { AttributeSource, AttributeUIComponent, MercurModules } from "@mercurjs/types"

import { ATTRIBUTE_MODULE } from "../../../modules/attribute"
import { createAttributesWorkflow } from "../../../workflows/attribute/workflows"
import { vendorAttributeHandle } from "../../../workflows/product-overview"
import type { VendorCreateAttributeType } from "../product-overview/validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data: attributes, metadata } = await query.graph({
    entity: "attribute",
    filters: req.filterableFields,
    ...req.queryConfig,
  })

  return res.json({
    attributes,
    count: metadata?.count,
    offset: metadata?.skip,
    limit: metadata?.take,
  })
}

// POST /vendor/attributes: create one of the store's own attributes for some
// categories. Products in them then show it, and can be required to fill it in.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreateAttributeType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const body = req.validatedBody
  const handle = vendorAttributeHandle(sellerId, body.name)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: existing } = await query.graph({ entity: "attribute", fields: ["id"], filters: { handle } })
  if (existing.length) {
    throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, `You already have an attribute called “${body.name}”.`)
  }
  const { result } = await createAttributesWorkflow(req.scope).run({
    input: {
      attributes: [
        {
          name: body.name,
          handle,
          source: AttributeSource.VENDOR,
          ui_component: body.ui_component as AttributeUIComponent,
          is_required: body.is_required,
          is_filterable: body.is_filterable,
          metadata: { library: true, ...(body.unit ? { unit: body.unit } : {}) },
          possible_values: body.values.map((value, rank) => ({ value, rank })),
          product_category_ids: body.product_category_ids,
        },
      ],
    },
  })
  const link = req.scope.resolve(ContainerRegistrationKeys.LINK)
  await link.create({
    [MercurModules.SELLER]: { seller_id: sellerId },
    [ATTRIBUTE_MODULE]: { attribute_id: result[0].id },
  })
  res.status(201).json({ attribute: result[0] })
}
