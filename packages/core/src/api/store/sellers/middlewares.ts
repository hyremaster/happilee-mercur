import {
  authenticate,
  validateAndTransformBody,
  validateAndTransformQuery,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MiddlewareRoute } from "@medusajs/medusa"
import { SellerStatus } from "@mercurjs/types"

import * as QueryConfig from "./query-config"
import { StoreGetSellersParams, StoreGetSellerParams } from "./validators"
import { StoreServiceabilityNotify } from "./[id]/serviceability/notify/validators"
import { StoreCreateStockSubscription } from "./[id]/stock-subscriptions/validators"
import { StoreSearchProductsBody } from "./[id]/products/search/validators"
import { StoreRecordSearchPick } from "./[id]/search/picks/validators"

function applySellerOpenFilters(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const now = new Date()

  req.filterableFields.status ??= SellerStatus.OPEN

  req.filterableFields.$and ??= []
    ; (req.filterableFields.$and as any[]).push(
      { $or: [{ closed_from: null }, { closed_from: { $gt: now } }] },
      { $or: [{ closed_to: null }, { closed_to: { $lt: now } }] }
    )

  next()
}

export const storeSellersMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/store/sellers/:id/products/search",
    middlewares: [validateAndTransformBody(StoreSearchProductsBody)],
  },
  {
    method: ["POST"],
    matcher: "/store/sellers/:id/search/picks",
    middlewares: [validateAndTransformBody(StoreRecordSearchPick)],
  },
  {
    method: ["GET"],
    matcher: "/store/sellers/:id/pages/:slug",
    middlewares: [
      authenticate("customer", ["session", "bearer"], {
        allowUnauthenticated: true,
      }),
    ],
  },
  {
    method: ["POST"],
    matcher: "/store/sellers/:id/serviceability/notify",
    middlewares: [
      // Signed in or not: a signed-in customer is counted once per pincode per day.
      authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      validateAndTransformBody(StoreServiceabilityNotify),
    ],
  },
  {
    method: ["GET"],
    matcher: "/store/sellers/:id/stock-subscriptions",
    middlewares: [
      authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
    ],
  },
  {
    method: ["POST"],
    matcher: "/store/sellers/:id/stock-subscriptions",
    middlewares: [
      authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      validateAndTransformBody(StoreCreateStockSubscription),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/store/sellers/:id/stock-subscriptions/:subscription_id",
    middlewares: [authenticate("customer", ["session", "bearer"])],
  },
  {
    method: ["GET"],
    matcher: "/store/sellers",
    middlewares: [
      validateAndTransformQuery(
        StoreGetSellersParams,
        QueryConfig.listSellerQueryConfig
      ),
      applySellerOpenFilters,
    ],
  },
  {
    method: ["GET"],
    matcher: "/store/sellers/:id",
    middlewares: [
      validateAndTransformQuery(
        StoreGetSellerParams,
        QueryConfig.retrieveSellerQueryConfig
      ),
      applySellerOpenFilters,
    ],
  },
]
