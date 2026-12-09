import { validateAndTransformBody } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorAssignBrandProducts,
  VendorCreateBrand,
  VendorUpdateBrand,
} from "./validators"

export const vendorBrandsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/vendor/brands",
    middlewares: [validateAndTransformBody(VendorCreateBrand)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/brands/:id",
    middlewares: [validateAndTransformBody(VendorUpdateBrand)],
  },
  {
    method: ["POST"],
    matcher: "/vendor/brands/:id/products",
    middlewares: [validateAndTransformBody(VendorAssignBrandProducts)],
  },
]
