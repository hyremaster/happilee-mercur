import { validateAndTransformBody } from "@medusajs/framework"
import { MiddlewareRoute } from "@medusajs/medusa"

import { VendorUpdateNotificationSettings } from "./validators"

export const vendorMobileNotificationSettingsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/mobile/notification-settings",
    middlewares: [validateAndTransformBody(VendorUpdateNotificationSettings)],
  },
]
