import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { StorefrontNavModuleService } from "../../../../../modules/storefront-nav"
import {
  createStorefrontSectionWorkflow,
  normalizePageSlug,
  resolveStorefrontPage,
} from "../../../../../workflows/storefront-nav"
import type { VendorCreatePageSectionType } from "../../validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const pageSlug = normalizePageSlug(req.params.slug)

  const navService = req.scope.resolve<StorefrontNavModuleService>(
    MercurModules.STOREFRONT_NAV
  )
  const [sections, preview] = await Promise.all([
    navService.listSellerPageSections(sellerId, pageSlug),
    resolveStorefrontPage(req.scope, sellerId, pageSlug, {
      hydrate: false,
      bypassCache: true,
    }),
  ])

  res.json({
    page_slug: pageSlug,
    sections,
    preview,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorCreatePageSectionType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const pageSlug = req.params.slug

  const { result: section } = await createStorefrontSectionWorkflow(
    req.scope
  ).run({
    input: {
      seller_id: sellerId,
      page_slug: pageSlug,
      ...req.validatedBody,
    },
  })

  res.status(201).json({ section })
}
