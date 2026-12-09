import { validateAndTransformBody } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorCreatePageSection,
  VendorReorderPageSections,
  VendorUpdatePageSection,
} from "./validators"

export const vendorPagesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/pages/:slug/sections",
    middlewares: [validateAndTransformBody(VendorCreatePageSection)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/pages/:slug/sections/reorder",
    middlewares: [validateAndTransformBody(VendorReorderPageSections)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/pages/:slug/sections/:section_id",
    middlewares: [validateAndTransformBody(VendorUpdatePageSection)],
  },
]
