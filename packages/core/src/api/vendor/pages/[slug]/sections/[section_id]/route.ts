import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import {
  deleteStorefrontSectionWorkflow,
  updateStorefrontSectionWorkflow,
} from "../../../../../../workflows/storefront-nav"
import type { VendorUpdatePageSectionType } from "../../../validators"

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdatePageSectionType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const pageSlug = req.params.slug
  const sectionId = req.params.section_id

  const { result: section } = await updateStorefrontSectionWorkflow(
    req.scope
  ).run({
    input: {
      seller_id: sellerId,
      page_slug: pageSlug,
      id: sectionId,
      ...req.validatedBody,
    },
  })

  res.json({ section })
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const pageSlug = req.params.slug
  const sectionId = req.params.section_id

  const { result } = await deleteStorefrontSectionWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      page_slug: pageSlug,
      id: sectionId,
    },
  })

  res.json(result)
}
