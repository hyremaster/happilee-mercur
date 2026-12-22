import { validateAndTransformQuery } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import { VendorInventoryOverviewParams } from "./validators"

export const vendorInventoryOverviewMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/vendor/inventory-overview",
    middlewares: [validateAndTransformQuery(VendorInventoryOverviewParams, {})],
  },
]
