import { authenticate, validateAndTransformBody } from "@medusajs/framework"
import { MiddlewareRoute } from "@medusajs/medusa"

import { clientIp, memberSessionGuard, rateLimit } from "../../../utils"
import {
  VendorCreateMobileSession,
  VendorRefreshMobileSession,
  VendorSetPushToken,
} from "./validators"

// These routes don't need a selected store (x-seller-id): they are about the
// signed-in person's devices. /vendor/* skips its own auth for them.
const member = authenticate("member", ["bearer"], { allowUnregistered: false })

export const vendorMobileSessionsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/mobile/sessions",
    middlewares: [
      rateLimit({ name: "mobile-session-create", limit: 20, windowMs: 15 * 60_000, key: clientIp }),
      member,
      validateAndTransformBody(VendorCreateMobileSession),
    ],
  },
  {
    method: ["GET"],
    matcher: "/vendor/mobile/sessions",
    middlewares: [member, memberSessionGuard],
  },
  {
    method: ["POST"],
    matcher: "/vendor/mobile/sessions/refresh",
    middlewares: [
      rateLimit({ name: "mobile-session-refresh", limit: 30, windowMs: 60_000, key: clientIp }),
      validateAndTransformBody(VendorRefreshMobileSession),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/mobile/sessions/current",
    middlewares: [member, memberSessionGuard],
  },
  {
    method: ["POST"],
    matcher: "/vendor/mobile/sessions/current/push-token",
    middlewares: [member, memberSessionGuard, validateAndTransformBody(VendorSetPushToken)],
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/mobile/sessions/current/push-token",
    middlewares: [member, memberSessionGuard],
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/mobile/sessions/:id",
    middlewares: [member, memberSessionGuard],
  },
]
