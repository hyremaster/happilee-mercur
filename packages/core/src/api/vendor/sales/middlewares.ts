import { validateAndTransformBody } from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorCreateSale,
  VendorDuplicateSale,
  VendorPreviewSale,
  VendorSetProductPricing,
  VendorUpdateSale,
} from "./validators"

// Settings for Sales & offers, and each product's MRP and selling prices.
export const vendorSalesMiddlewares: MiddlewareRoute[] = [
  { method: ["POST"], matcher: "/vendor/sales", middlewares: [validateAndTransformBody(VendorCreateSale)] },
  { method: ["POST"], matcher: "/vendor/sale-preview", middlewares: [validateAndTransformBody(VendorPreviewSale)] },
  { method: ["POST"], matcher: "/vendor/sales/:id", middlewares: [validateAndTransformBody(VendorUpdateSale)] },
  { method: ["POST"], matcher: "/vendor/sales/:id/duplicate", middlewares: [validateAndTransformBody(VendorDuplicateSale)] },
  { method: ["POST"], matcher: "/vendor/products/:id/pricing", middlewares: [validateAndTransformBody(VendorSetProductPricing)] },
]
