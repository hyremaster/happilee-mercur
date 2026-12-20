import { defineMiddlewares } from "@medusajs/medusa"

import { adminMiddlewares } from "./admin/middlewares"
import { storeMiddlewares } from "./store/middlewares"
import { vendorMiddlewares } from "./vendor/middlewares"
import { hooksRoutesMiddlewares } from "./hooks/middlewares"
import { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"
import VendorUIModuleService from "../modules/vendor-ui/services/vendor-ui-module-service"
import AdminUIModuleService from "../modules/admin-ui/services/admin-ui-module-service"
import { DashboardBase } from "../utils/dashboard/dashboard-base"
import { safeErrorHandler } from "../utils/errors/safe-error-handler"
import { clientIp, rateLimit } from "./utils/rate-limit"
import { memberPasswordResetGuard } from "./utils/member-password-reset-guard"

const bodyText = (req: MedusaRequest, field: "email" | "identifier") => {
  const value = (req.body as Record<string, unknown> | undefined)?.[field]
  return typeof value === "string" ? value.trim().toLowerCase() : null
}
const signInEmail = (req: MedusaRequest) => bodyText(req, "email")

function dashboardMiddleware(service: DashboardBase) {
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const options = service.getOptions()
    if (options.disable) {
      return next()
    }
    const app = service.getApp()
    app(req, res, next)
  }
}

export default defineMiddlewares({
  // Database details (tables, columns, other stores' values) never reach clients.
  errorHandler: safeErrorHandler(),
  routes: [
    ...adminMiddlewares,
    ...storeMiddlewares,
    ...vendorMiddlewares,
    ...hooksRoutesMiddlewares,
    {
      // Store staff sign-in (web panel and mobile app): slow down password guessing.
      matcher: "/auth/member/emailpass",
      method: ["POST"],
      middlewares: [
        rateLimit({
          name: "member-sign-in",
          limit: 10,
          windowMs: 15 * 60_000,
          key: (req) => {
            const email = signInEmail(req)
            return email ? `${clientIp(req)}:${email}` : null
          },
        }),
        rateLimit({ name: "member-sign-in-ip", limit: 50, windowMs: 15 * 60_000, key: clientIp }),
      ],
    },
    {
      // Store staff asking for a password reset email: limit per address and per IP.
      matcher: "/auth/member/emailpass/reset-password",
      method: ["POST"],
      middlewares: [
        rateLimit({
          name: "member-reset-request",
          limit: 3,
          windowMs: 15 * 60_000,
          key: (req) => {
            const identifier = bodyText(req, "identifier")
            return identifier ? `${clientIp(req)}:${identifier}` : null
          },
        }),
        rateLimit({ name: "member-reset-request-ip", limit: 20, windowMs: 15 * 60_000, key: clientIp }),
      ],
    },
    {
      // Setting the new password with a reset link: one use per link, signs out phones.
      matcher: "/auth/member/emailpass/update",
      method: ["POST"],
      middlewares: [
        rateLimit({ name: "member-reset-update-ip", limit: 10, windowMs: 15 * 60_000, key: clientIp }),
        memberPasswordResetGuard,
      ],
    },
    {
      // Happilee SSO entry point — public; auth is the signed Happilee JWT
      matcher: "/sso",
      method: ["GET", "POST"],
      middlewares: [],
    },
    {
      matcher: "*",
      method: ["GET"],
      middlewares: [(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
        const adminUI = req.scope.resolve<AdminUIModuleService>(MercurModules.ADMIN_UI)
        const vendorUI = req.scope.resolve<VendorUIModuleService>(MercurModules.VENDOR_UI)

        dashboardMiddleware(adminUI)(req, res, (err?: any) => {
          if (err) return next(err)
          dashboardMiddleware(vendorUI)(req, res, next)
        })
      }],
    },
  ],
})
