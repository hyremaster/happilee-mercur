import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { reorderStorefrontSectionsWorkflow } from "../../../../../../workflows/storefront-nav"
import type { VendorReorderPageSectionsType } from "../../../validators"

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorReorderPageSectionsType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const pageSlug = req.params.slug

  const { result: sections } = await reorderStorefrontSectionsWorkflow(
    req.scope
  ).run({
    input: {
      seller_id: sellerId,
      page_slug: pageSlug,
      section_ids: req.validatedBody.section_ids,
    },
  })

  res.json({ sections })
}
