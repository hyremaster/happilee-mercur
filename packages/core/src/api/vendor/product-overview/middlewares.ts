import { validateAndTransformBody, validateAndTransformQuery } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import { VendorCreateAttribute, VendorProductBatch, VendorProductOverviewParams, VendorUpdateAttribute } from "./validators"

// Products workspace: readiness overview, bulk actions and the attribute library.
export const vendorProductOverviewMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/vendor/product-overview",
    middlewares: [validateAndTransformQuery(VendorProductOverviewParams, {})],
  },
  {
    method: ["POST"],
    matcher: "/vendor/product-batch",
    middlewares: [validateAndTransformBody(VendorProductBatch)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/attributes",
    middlewares: [validateAndTransformBody(VendorCreateAttribute)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/attributes/:id",
    middlewares: [validateAndTransformBody(VendorUpdateAttribute)],
  },
]
