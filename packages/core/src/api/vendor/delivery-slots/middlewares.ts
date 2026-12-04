import { validateAndTransformBody } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorUpsertDeliveryChargeRule,
  VendorUpsertSlotOverride,
  VendorUpsertSlotTemplate,
} from "./validators"

export const vendorDeliverySlotsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/delivery-slots/locations/:location_id/templates",
    middlewares: [validateAndTransformBody(VendorUpsertSlotTemplate)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/delivery-slots/locations/:location_id/overrides",
    middlewares: [validateAndTransformBody(VendorUpsertSlotOverride)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/delivery-slots/charge-rules",
    middlewares: [validateAndTransformBody(VendorUpsertDeliveryChargeRule)],
  },
]
