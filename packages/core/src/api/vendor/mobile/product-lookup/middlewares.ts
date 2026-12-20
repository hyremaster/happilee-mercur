import { validateAndTransformQuery } from "@medusajs/framework"
import { MiddlewareRoute } from "@medusajs/medusa"

import { VendorProductLookupParams } from "./validators"

export const vendorMobileProductLookupMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/vendor/mobile/product-lookup",
    middlewares: [validateAndTransformQuery(VendorProductLookupParams, {})],
  },
]
