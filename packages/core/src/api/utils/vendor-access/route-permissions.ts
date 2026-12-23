/**
 * Which permission each vendor API route needs. One table for the whole
 * `/vendor/*` surface, read by `vendorAccessMiddleware`.
 *
 * - The first rule whose path matches wins, so specific paths go before
 *   `:param` and `/*` paths that would also match them.
 * - A route with no matching rule, or a method the rule doesn't list, is
 *   refused (deny by default). The route-coverage unit test fails when a new
 *   route file has no rule.
 * - `MEMBER` = any member of the store, no permission needed (own profile,
 *   lookups every form needs).
 * - `PUBLIC` = handled before the vendor auth/seller checks (sign-up, store
 *   onboarding before a store exists, invite acceptance).
 * - `sellerParam` = the route names its store in the path (`/:id`) and skips
 *   the `x-seller-id` middleware; the store comes from that parameter.
 * - `sameSeller` = the route names its store in the path but runs under the
 *   selected store (`x-seller-id`); the two must match, in every mode.
 */

export const MEMBER = "member" as const
export const PUBLIC = "public" as const

export type VendorRoutePermission = { resource: string; operation: string }
export type VendorRouteAccess = VendorRoutePermission | typeof MEMBER | typeof PUBLIC
export type HttpMethod = "GET" | "POST" | "DELETE"

/** The record a route works on, for branch-limited members. */
export type VendorRouteBranch = {
  kind: "order" | "return" | "payment" | "location"
  param: string
}

export type VendorRouteRule = {
  path: string
  methods: Partial<Record<HttpMethod, VendorRouteAccess>>
  sellerParam?: string
  sameSeller?: string
  branch?: VendorRouteBranch
  /** Methods only members with all branches may use (adding/removing branches). */
  allBranchesOnly?: HttpMethod[]
}


const p = (resource: string, operation: string): VendorRoutePermission => ({
  resource,
  operation,
})

/** GET read, POST create on a collection; GET read, POST update, DELETE delete on an item. */
const crud = (base: string, resource: string): VendorRouteRule[] => [
  { path: base, methods: { GET: p(resource, "read"), POST: p(resource, "create") } },
  {
    path: `${base}/:id`,
    methods: {
      GET: p(resource, "read"),
      POST: p(resource, "update"),
      DELETE: p(resource, "delete"),
    },
  },
]

/** Sub-routes of an item: GET read, POST/DELETE update. */
const nested = (path: string, resource: string): VendorRouteRule => ({
  path,
  methods: {
    GET: p(resource, "read"),
    POST: p(resource, "update"),
    DELETE: p(resource, "update"),
  },
})

/** GET read, POST update, DELETE delete. */
const byMethod = (path: string, resource: string): VendorRouteRule => ({
  path,
  methods: {
    GET: p(resource, "read"),
    POST: p(resource, "update"),
    DELETE: p(resource, "delete"),
  },
})

const member = (path: string, methods: HttpMethod[] = ["GET"]): VendorRouteRule => ({
  path,
  methods: Object.fromEntries(methods.map((m) => [m, MEMBER])),
})

const STORE = "/vendor/store-onboarding/:id"

export const VENDOR_ROUTE_RULES: VendorRouteRule[] = [
  // Public: no store yet, or the route authenticates itself.
  { path: "/vendor/sellers", methods: { GET: PUBLIC, POST: PUBLIC } },
  { path: "/vendor/sellers/select", methods: { POST: PUBLIC } },
  { path: "/vendor/feature-flags", methods: { GET: PUBLIC } },
  { path: "/vendor/stores", methods: { GET: PUBLIC } },
  { path: "/vendor/storefront-templates", methods: { GET: PUBLIC } },
  { path: "/vendor/members/invites/accept", methods: { POST: PUBLIC } },
  // Mobile device sessions authenticate themselves and need no store.
  { path: "/vendor/mobile/sessions", methods: { GET: PUBLIC, POST: PUBLIC } },
  { path: "/vendor/mobile/sessions/refresh", methods: { POST: PUBLIC } },
  { path: "/vendor/auth/methods", methods: { GET: PUBLIC } },
  { path: "/vendor/mobile/config", methods: { GET: PUBLIC } },
  { path: "/vendor/mobile/sessions/current", methods: { DELETE: PUBLIC } },
  {
    path: "/vendor/mobile/sessions/current/push-token",
    methods: { POST: PUBLIC, DELETE: PUBLIC },
  },
  { path: "/vendor/mobile/sessions/:id", methods: { DELETE: PUBLIC } },
  { path: "/vendor/store-onboarding", methods: { GET: PUBLIC, POST: PUBLIC } },
  { path: "/vendor/store-onboarding/check-handle", methods: { GET: PUBLIC } },
  { path: "/vendor/store-onboarding/default-statuses", methods: { GET: PUBLIC } },
  {
    path: "/vendor/store-onboarding/drafts/*",
    methods: { GET: PUBLIC, POST: PUBLIC, DELETE: PUBLIC },
  },
  { path: "/vendor/store-onboarding/drafts", methods: { GET: PUBLIC, POST: PUBLIC } },

  // Any member of the store.
  member("/vendor/members/me", ["GET", "POST"]),
  member("/vendor/mobile/notification-settings", ["GET", "POST"]),
  member("/vendor/mobile/profile"),
  { path: "/vendor/sellers/me", methods: { GET: MEMBER, POST: p("seller", "update") } },
  { path: "/vendor/sellers/:id/members/me", methods: { GET: MEMBER }, sameSeller: "id" },
  member("/vendor/stores/features"),
  member("/vendor/subscription"),
  member("/vendor/uploads", ["POST"]),
  member("/vendor/currencies"),
  member("/vendor/currencies/:code"),
  member("/vendor/regions"),
  member("/vendor/regions/:id"),
  member("/vendor/refund-reasons"),
  member("/vendor/refund-reasons/:id"),
  member("/vendor/return-reasons"),
  member("/vendor/return-reasons/:id"),
  member("/vendor/price-preferences"),
  member("/vendor/price-preferences/:id"),
  member("/vendor/sales-channels"),
  member("/vendor/sales-channels/:id"),
  member("/vendor/shipping-option-types"),
  member("/vendor/shipping-option-types/:id"),
  member("/vendor/product-types"),
  member("/vendor/product-types/:id"),
  member("/vendor/product-tags/:id"),
  { path: "/vendor/product-tags", methods: { GET: MEMBER, POST: p("product", "update") } },
  member("/vendor/collections"),
  member("/vendor/collections/:id"),
  { path: "/vendor/collections/:id/products", methods: { POST: p("product", "update") } },
  { path: "/vendor/sales-channels/:id/products", methods: { POST: p("product", "update") } },

  // Orders
  { path: "/vendor/orders", methods: { GET: p("order", "read") } },
  { path: "/vendor/order-status-counts", methods: { GET: p("order", "read") } },
  { path: "/vendor/mobile/order-summary", methods: { GET: p("order", "read") } },
  { path: "/vendor/orders/:id/branch-options", methods: { GET: p("order", "read") }, branch: { kind: "order", param: "id" } },
  { path: "/vendor/orders/:id/move-branch", methods: { POST: p("order", "move_branch") }, branch: { kind: "order", param: "id" } },
  { path: "/vendor/orders/:id", methods: { GET: p("order", "read") }, branch: { kind: "order", param: "id" } },
  { path: "/vendor/orders/:id/changes", methods: { GET: p("order", "read") }, branch: { kind: "order", param: "id" } },
  { path: "/vendor/orders/:id/preview", methods: { GET: p("order", "read") }, branch: { kind: "order", param: "id" } },
  {
    path: "/vendor/orders/:id/store-status",
    methods: { GET: p("order", "read"), POST: p("order", "update") },
    branch: { kind: "order", param: "id" },
  },
  { path: "/vendor/orders/:id/complete", methods: { POST: p("order", "update") }, branch: { kind: "order", param: "id" } },
  { path: "/vendor/orders/:id/cancel", methods: { POST: p("order", "cancel") }, branch: { kind: "order", param: "id" } },
  { path: "/vendor/orders/:id/fulfillments", methods: { POST: p("order", "fulfill") }, branch: { kind: "order", param: "id" } },
  {
    path: "/vendor/orders/:id/fulfillments/:fulfillment_id/*",
    methods: { POST: p("order", "fulfill") },
    branch: { kind: "order", param: "id" },
  },
  {
    path: "/vendor/orders/:id/payment/mark-as-paid",
    methods: { POST: p("order", "collect_payment") },
    branch: { kind: "order", param: "id" },
  },
  { path: "/vendor/payments", methods: { GET: p("order", "read") } },
  { path: "/vendor/payments/payment-providers", methods: { GET: p("order", "read") } },
  { path: "/vendor/payments/:id", methods: { GET: p("order", "read") }, branch: { kind: "payment", param: "id" } },
  { path: "/vendor/payments/:id/capture", methods: { POST: p("order", "collect_payment") }, branch: { kind: "payment", param: "id" } },
  { path: "/vendor/payments/:id/refund", methods: { POST: p("order", "refund") }, branch: { kind: "payment", param: "id" } },

  // Returns
  { path: "/vendor/returns", methods: { GET: p("return", "read"), POST: p("return", "create") } },
  {
    path: "/vendor/returns/:id",
    methods: { GET: p("return", "read"), POST: p("return", "update") },
    branch: { kind: "return", param: "id" },
  },
  {
    path: "/vendor/returns/:id/*",
    methods: { POST: p("return", "update"), DELETE: p("return", "update") },
    branch: { kind: "return", param: "id" },
  },

  // Customers
  { path: "/vendor/customers", methods: { GET: p("customer", "read") } },
  { path: "/vendor/customers/:id", methods: { GET: p("customer", "read") } },

  // Delivery slots and charges
  {
    path: "/vendor/delivery-slots/charge-rules",
    methods: { GET: p("delivery_charge", "read"), POST: p("delivery_charge", "update") },
  },
  {
    path: "/vendor/delivery-slots/locations/:location_id",
    methods: { GET: p("delivery_slot", "read") },
    branch: { kind: "location", param: "location_id" },
  },
  {
    path: "/vendor/delivery-slots/locations/:location_id/*",
    methods: { POST: p("delivery_slot", "update"), DELETE: p("delivery_slot", "update") },
    branch: { kind: "location", param: "location_id" },
  },

  // Products
  ...crud("/vendor/products", "product"),
  {
    path: "/vendor/products/:id/sale-rules",
    methods: { GET: p("sale_rule", "read"), POST: p("sale_rule", "update") },
  },
  nested("/vendor/products/:id/*", "product"),
  { path: "/vendor/product-variants", methods: { GET: p("product", "read") } },
  { path: "/vendor/mobile/product-lookup", methods: { GET: p("product", "read") } },
  { path: "/vendor/product-overview", methods: { GET: p("product", "read") } },
  { path: "/vendor/product-overview/:id", methods: { GET: p("product", "read") } },
  { path: "/vendor/product-batch", methods: { POST: p("product", "update") } },
  { path: "/vendor/attribute-library", methods: { GET: p("product", "read") } },
  { path: "/vendor/attributes", methods: { GET: MEMBER, POST: p("product", "update") } },
  {
    path: "/vendor/attributes/:id",
    methods: { POST: p("product", "update"), DELETE: p("product", "update") },
  },

  // Categories, brands
  ...crud("/vendor/product-categories", "category"),
  { path: "/vendor/product-categories/:id/products", methods: { POST: p("category", "update") } },
  ...crud("/vendor/brands", "brand"),
  { path: "/vendor/brands/:id/products", methods: { POST: p("brand", "update") } },

  // Inventory
  { path: "/vendor/inventory-overview", methods: { GET: p("inventory", "read") } },
  { path: "/vendor/inventory-overview/:id", methods: { GET: p("inventory", "read") } },
  { path: "/vendor/inventory-items/location-levels/batch", methods: { POST: p("inventory", "update") } },
  ...crud("/vendor/inventory-items", "inventory"),
  {
    ...nested("/vendor/inventory-items/:id/location-levels/:location_id", "inventory"),
    branch: { kind: "location", param: "location_id" },
  },
  nested("/vendor/inventory-items/:id/*", "inventory"),

  // Price lists
  ...crud("/vendor/price-lists", "price_list"),
  nested("/vendor/price-lists/:id/*", "price_list"),

  // Promotions, campaigns
  {
    path: "/vendor/promotions/rule-attribute-options/:rule_type",
    methods: { GET: p("promotion", "read") },
  },
  {
    path: "/vendor/promotions/rule-value-options/:rule_type/:rule_attribute_id",
    methods: { GET: p("promotion", "read") },
  },
  ...crud("/vendor/promotions", "promotion"),
  nested("/vendor/promotions/:id/*", "promotion"),
  ...crud("/vendor/campaigns", "campaign"),
  ...crud("/vendor/sales", "sale"),
  { path: "/vendor/sales/:id/end", methods: { POST: p("sale", "update") } },
  { path: "/vendor/sales/:id/duplicate", methods: { POST: p("sale", "create") } },
  { path: "/vendor/sale-preview", methods: { POST: p("sale", "read") } },
  { path: "/vendor/campaigns/:id/promotions", methods: { POST: p("campaign", "update") } },

  // Refill reminders
  {
    path: "/vendor/refill-reminders/config",
    methods: { GET: p("refill_reminder", "read"), POST: p("refill_reminder", "update") },
  },
  { path: "/vendor/refill-reminders/overview", methods: { GET: p("refill_reminder", "read") } },
  { path: "/vendor/refill-reminders/compute", methods: { POST: p("refill_reminder", "update") } },
  { path: "/vendor/refill-reminders/dispatches", methods: { GET: p("refill_reminder", "read") } },
  {
    path: "/vendor/refill-reminders/dispatches/:id/*",
    methods: { POST: p("refill_reminder", "update") },
  },
  { path: "/vendor/refill-reminders/items", methods: { GET: p("refill_reminder", "read") } },
  { path: "/vendor/refill-reminders/items/import", methods: { POST: p("refill_reminder", "update") } },
  {
    path: "/vendor/refill-reminders/items/:id",
    methods: { POST: p("refill_reminder", "update"), DELETE: p("refill_reminder", "delete") },
  },

  // Store details and users
  {
    path: "/vendor/sellers/:id",
    methods: { GET: p("seller", "read"), POST: p("seller", "update") },
    sameSeller: "id",
  },
  { path: "/vendor/sellers/:id/address", methods: { POST: p("seller", "update") }, sameSeller: "id" },
  {
    path: "/vendor/sellers/:id/payment-details",
    methods: { POST: p("seller", "update") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/professional-details",
    methods: { POST: p("seller", "update"), DELETE: p("seller", "update") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/members/invites",
    methods: { GET: p("seller_member", "read") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/members/invites/:invite_id/link",
    methods: { POST: p("seller_member", "create") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/members/invites/:invite_id/resend",
    methods: { POST: p("seller_member", "create") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/members/invites/:invite_id",
    methods: { DELETE: p("seller_member", "create") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/team/activity",
    methods: { GET: p("seller_member", "read") },
    sameSeller: "id",
  },
  // The handler allows only the store owner.
  { path: "/vendor/sellers/:id/team/ownership", methods: { POST: MEMBER }, sameSeller: "id" },
  {
    path: "/vendor/sellers/:id/members",
    methods: { GET: p("seller_member", "read"), POST: p("seller_member", "create") },
    sameSeller: "id",
  },
  {
    path: "/vendor/sellers/:id/members/:member_id",
    methods: { POST: p("seller_member", "update"), DELETE: p("seller_member", "delete") },
    sameSeller: "id",
  },
  member("/vendor/permissions"),
  {
    path: "/vendor/roles",
    methods: { GET: p("seller_member", "read"), POST: p("seller_member", "create") },
  },
  {
    path: "/vendor/roles/:id",
    methods: {
      GET: p("seller_member", "read"),
      POST: p("seller_member", "update"),
      DELETE: p("seller_member", "delete"),
    },
  },

  // Locations and shipping
  ...crud("/vendor/stock-locations", "location").map((rule) =>
    rule.path.endsWith(":id")
      ? { ...rule, branch: { kind: "location" as const, param: "id" }, allBranchesOnly: ["DELETE" as const] }
      : { ...rule, allBranchesOnly: ["POST" as const] }
  ),
  {
    path: "/vendor/stock-locations/:id/*",
    methods: { POST: p("location", "update") },
    branch: { kind: "location", param: "id" },
  },
  { path: "/vendor/fulfillment-providers", methods: { GET: p("shipping", "read") } },
  { path: "/vendor/fulfillment-providers/:id/options", methods: { GET: p("shipping", "read") } },
  { path: "/vendor/fulfillment-sets/:id", methods: { DELETE: p("shipping", "delete") } },
  { path: "/vendor/fulfillment-sets/:id/service-zones", methods: { POST: p("shipping", "create") } },
  {
    path: "/vendor/fulfillment-sets/:id/service-zones/:zone_id",
    methods: { GET: p("shipping", "read"), POST: p("shipping", "update"), DELETE: p("shipping", "delete") },
  },
  ...crud("/vendor/shipping-options", "shipping"),
  { path: "/vendor/shipping-options/:id/rules/batch", methods: { POST: p("shipping", "update") } },
  ...crud("/vendor/shipping-profiles", "shipping"),

  // Integrations, storefront, search, payouts
  { path: "/vendor/integrations", methods: { GET: p("integration", "read") } },
  byMethod("/vendor/integrations/:provider_id", "integration"),
  byMethod("/vendor/integrations/:provider_id/*", "integration"),
  { path: "/vendor/navigation", methods: { GET: p("storefront_navigation", "read") } },
  nested("/vendor/navigation/*", "storefront_navigation"),
  { path: "/vendor/pages", methods: { GET: p("storefront_page", "read") } },
  nested("/vendor/pages/*", "storefront_page"),
  byMethod("/vendor/search/*", "search"),
  { path: "/vendor/payouts", methods: { GET: p("payout", "read") } },
  { path: "/vendor/payouts/:id", methods: { GET: p("payout", "read") } },
  { path: "/vendor/payout-accounts", methods: { GET: p("payout", "read"), POST: p("payout", "update") } },
  { path: "/vendor/payout-accounts/:id", methods: { GET: p("payout", "read") } },
  { path: "/vendor/payout-accounts/:id/onboarding", methods: { POST: p("payout", "update") } },

  // Store settings under store-onboarding (store comes from the path).
  {
    path: STORE,
    methods: { GET: p("seller", "read"), POST: p("seller", "update") },
    sellerParam: "id",
  },
  {
    path: `${STORE}/locations`,
    methods: { GET: p("location", "read"), POST: p("location", "create") },
    sellerParam: "id",
    allBranchesOnly: ["POST"],
  },
  {
    path: `${STORE}/locations/:location_id`,
    methods: { POST: p("location", "update"), DELETE: p("location", "delete") },
    sellerParam: "id",
    branch: { kind: "location", param: "location_id" },
    allBranchesOnly: ["DELETE"],
  },
  {
    path: `${STORE}/delivery-areas`,
    methods: { GET: p("location", "read"), POST: p("location", "update") },
    sellerParam: "id",
  },
  {
    path: `${STORE}/delivery-areas/:area_id`,
    methods: { POST: p("location", "update"), DELETE: p("location", "update") },
    sellerParam: "id",
  },
  { path: `${STORE}/delivery-areas-test`, methods: { POST: p("location", "read") }, sellerParam: "id" },
  { path: `${STORE}/delivery-requests`, methods: { GET: p("location", "read") }, sellerParam: "id" },
  { path: `${STORE}/coverage`, methods: { GET: p("location", "read") }, sellerParam: "id" },
  {
    path: `${STORE}/payment-gateways`,
    methods: { GET: p("payment_gateway", "read"), POST: p("payment_gateway", "update") },
    sellerParam: "id",
  },
  {
    path: `${STORE}/payment-gateways/:gateway_id`,
    methods: { POST: p("payment_gateway", "update"), DELETE: p("payment_gateway", "delete") },
    sellerParam: "id",
  },
]

type CompiledRule = VendorRouteRule & { regex: RegExp; paramNames: string[] }

const compile = (rule: VendorRouteRule): CompiledRule => {
  const paramNames: string[] = []
  let source = rule.path
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/:([a-z_]+)/g, (_match, name: string) => {
      paramNames.push(name)
      return "([^/]+)"
    })
  if (source.endsWith("/*")) {
    source = `${source.slice(0, -2)}/.+`
  }
  return { ...rule, regex: new RegExp(`^${source}/?$`), paramNames }
}

const COMPILED = VENDOR_ROUTE_RULES.map(compile)

export type VendorRouteMatch = {
  rule: VendorRouteRule
  access: VendorRouteAccess | undefined
  params: Record<string, string>
}

/** First rule whose path matches; `access` is undefined when the rule doesn't allow the method. */
export const matchVendorRoute = (
  method: string,
  path: string
): VendorRouteMatch | undefined => {
  const clean = path.split("?")[0]
  for (const rule of COMPILED) {
    const found = rule.regex.exec(clean)
    if (!found) {
      continue
    }
    const params: Record<string, string> = {}
    rule.paramNames.forEach((name, index) => {
      params[name] = decodeURIComponent(found[index + 1])
    })
    return {
      rule,
      access: rule.methods[method.toUpperCase() as HttpMethod],
      params,
    }
  }
  return undefined
}
