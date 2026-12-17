import { validateAndTransformBody, validateAndTransformQuery } from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorSearchAnalyticsQuery,
  VendorTrySearchQuery,
  VendorUpdateTrendingTerm,
  VendorUpsertSearchOverride,
  VendorUpsertSearchSynonym,
  VendorUpsertTrendingTerm,
} from "./validators"

const resource = "search"
const read = [{ resource, operation: PolicyOperation.read }]
const update = [{ resource, operation: PolicyOperation.update }]
const remove = [{ resource, operation: PolicyOperation.delete }]

// Settings → Search. Store administrators only (RBAC `search` policies).
export const vendorSearchMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/vendor/search/analytics",
    middlewares: [validateAndTransformQuery(VendorSearchAnalyticsQuery, {})],
    policies: read,
  },
  {
    method: ["GET"],
    matcher: "/vendor/search/try",
    middlewares: [validateAndTransformQuery(VendorTrySearchQuery, {})],
    policies: read,
  },
  { method: ["GET"], matcher: "/vendor/search/synonyms", middlewares: [], policies: read },
  {
    method: ["POST"],
    matcher: "/vendor/search/synonyms",
    middlewares: [validateAndTransformBody(VendorUpsertSearchSynonym)],
    policies: update,
  },
  {
    method: ["POST"],
    matcher: "/vendor/search/synonyms/seed-pharmacy",
    middlewares: [],
    policies: update,
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/search/synonyms/:id",
    middlewares: [],
    policies: remove,
  },
  { method: ["GET"], matcher: "/vendor/search/overrides", middlewares: [], policies: read },
  {
    method: ["POST"],
    matcher: "/vendor/search/overrides",
    middlewares: [validateAndTransformBody(VendorUpsertSearchOverride)],
    policies: update,
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/search/overrides/:id",
    middlewares: [],
    policies: remove,
  },
  { method: ["POST"], matcher: "/vendor/search/reindex", middlewares: [], policies: update },
  { method: ["GET"], matcher: "/vendor/search/trending", middlewares: [], policies: read },
  {
    method: ["POST"],
    matcher: "/vendor/search/trending/terms",
    middlewares: [validateAndTransformBody(VendorUpsertTrendingTerm)],
    policies: update,
  },
  {
    method: ["POST"],
    matcher: "/vendor/search/trending/terms/:id",
    middlewares: [validateAndTransformBody(VendorUpdateTrendingTerm)],
    policies: update,
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/search/trending/terms/:id",
    middlewares: [],
    policies: remove,
  },
]
