import { validateAndTransformBody } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorUpsertSearchOverride,
  VendorUpsertSearchSynonym,
} from "./validators"

export const vendorSearchMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/search/synonyms",
    middlewares: [validateAndTransformBody(VendorUpsertSearchSynonym)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/search/overrides",
    middlewares: [validateAndTransformBody(VendorUpsertSearchOverride)],
  },
]
