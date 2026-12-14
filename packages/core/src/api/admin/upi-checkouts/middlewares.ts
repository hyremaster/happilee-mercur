import { MiddlewareRoute } from "@medusajs/framework/http"
import { validateAndTransformBody } from "@medusajs/framework"

import { AdminSetStoreUpiIntent } from "./validators"

export const adminUpiPaymentMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/admin/sellers/:id/upi-intent",
    middlewares: [validateAndTransformBody(AdminSetStoreUpiIntent)],
  },
]
