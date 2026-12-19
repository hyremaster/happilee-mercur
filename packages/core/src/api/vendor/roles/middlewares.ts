import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorCreateRole,
  VendorDeleteRoleParams,
  VendorUpdateRole,
} from "./validators"

export const vendorRolesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/roles",
    middlewares: [validateAndTransformBody(VendorCreateRole)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/roles/:id",
    middlewares: [validateAndTransformBody(VendorUpdateRole)],
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/roles/:id",
    middlewares: [validateAndTransformQuery(VendorDeleteRoleParams, {})],
  },
]
