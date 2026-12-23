import { validateAndTransformQuery } from "@medusajs/framework"
import { MiddlewareRoute } from "@medusajs/medusa"

import { VendorOrderSummaryParams } from "./validators"

export const vendorMobileOrderSummaryMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/vendor/mobile/order-summary",
    middlewares: [validateAndTransformQuery(VendorOrderSummaryParams, {})],
  },
]
