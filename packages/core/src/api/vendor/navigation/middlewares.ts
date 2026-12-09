import { validateAndTransformBody } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import { VendorUpsertCategoryMerchandising } from "./validators"

export const vendorNavigationMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/navigation/categories/:category_id",
    middlewares: [
      validateAndTransformBody(VendorUpsertCategoryMerchandising),
    ],
  },
]
