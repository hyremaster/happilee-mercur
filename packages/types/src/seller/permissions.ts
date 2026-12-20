import { StoreFeatureKey, StoreFeatureMap } from "../marketplace/features"
import { SellerRole } from "./common"

/**
 * Vendor permission catalogue: the single list of what a store's staff can be
 * allowed to do. The API access check, the built-in roles, the role editor and
 * the vendor panel's menu gating all read it. Adding a vendor area means adding
 * one entry here and mapping its routes in the core route-permission table.
 *
 * A permission key is `<resource>:<operation>`, matching Medusa RBAC policies.
 */

export enum VendorPermissionGroup {
  ORDERS = "orders",
  CATALOGUE = "catalogue",
  CUSTOMERS = "customers",
  MARKETING = "marketing",
  SETTINGS = "settings",
}

export const VendorPermissionOperation = {
  READ: "read",
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  FULFILL: "fulfill",
  CANCEL: "cancel",
  REFUND: "refund",
  COLLECT_PAYMENT: "collect_payment",
  MOVE_BRANCH: "move_branch",
} as const

export type VendorPermissionOperation =
  (typeof VendorPermissionOperation)[keyof typeof VendorPermissionOperation]

export type VendorPermissionExtra = {
  operation: VendorPermissionOperation
  label: string
}

export type VendorPermissionArea = {
  /** RBAC resource name. */
  resource: string
  group: VendorPermissionGroup
  label: string
  /** Standard actions offered for this area (read/create/update/delete). */
  operations: VendorPermissionOperation[]
  /** Area-specific actions shown as "More actions". */
  extras?: VendorPermissionExtra[]
  /** The area exists only for stores that have this feature switched on. */
  feature?: StoreFeatureKey
  /** Short warning shown next to areas that expose sensitive data or control access. */
  sensitive?: string
  description?: string
}

const {
  READ,
  CREATE,
  UPDATE,
  DELETE,
  FULFILL,
  CANCEL,
  REFUND,
  COLLECT_PAYMENT,
  MOVE_BRANCH,
} = VendorPermissionOperation
const CRUD: VendorPermissionOperation[] = [READ, CREATE, UPDATE, DELETE]

export const VENDOR_PERMISSION_AREAS: VendorPermissionArea[] = [
  // Orders
  {
    resource: "order",
    group: VendorPermissionGroup.ORDERS,
    label: "Orders",
    operations: [READ, UPDATE],
    extras: [
      { operation: FULFILL, label: "Fulfil and ship" },
      { operation: CANCEL, label: "Cancel" },
      { operation: REFUND, label: "Refund" },
      { operation: COLLECT_PAYMENT, label: "Mark as paid" },
      { operation: MOVE_BRANCH, label: "Move to another branch" },
    ],
  },
  {
    resource: "return",
    group: VendorPermissionGroup.ORDERS,
    label: "Returns",
    operations: [READ, CREATE, UPDATE],
  },
  {
    resource: "delivery_slot",
    group: VendorPermissionGroup.ORDERS,
    label: "Delivery slots",
    operations: [READ, UPDATE],
    feature: StoreFeatureKey.DELIVERY_SLOTS,
  },
  {
    resource: "delivery_charge",
    group: VendorPermissionGroup.ORDERS,
    label: "Delivery charges",
    operations: [READ, UPDATE],
    feature: StoreFeatureKey.DELIVERY_CHARGE_RULES,
  },
  // Catalogue
  {
    resource: "product",
    group: VendorPermissionGroup.CATALOGUE,
    label: "Products",
    operations: CRUD,
  },
  {
    resource: "sale_rule",
    group: VendorPermissionGroup.CATALOGUE,
    label: "Sale rules",
    operations: [READ, UPDATE],
    feature: StoreFeatureKey.PRODUCT_SALE_RULES,
    description: "Price caps and items that can't be sold online",
  },
  {
    resource: "category",
    group: VendorPermissionGroup.CATALOGUE,
    label: "Categories",
    operations: CRUD,
  },
  {
    resource: "brand",
    group: VendorPermissionGroup.CATALOGUE,
    label: "Brands",
    operations: CRUD,
    feature: StoreFeatureKey.BRANDS,
  },
  {
    resource: "inventory",
    group: VendorPermissionGroup.CATALOGUE,
    label: "Inventory",
    operations: CRUD,
  },
  {
    resource: "price_list",
    group: VendorPermissionGroup.CATALOGUE,
    label: "Price lists",
    operations: CRUD,
  },
  // Customers
  {
    resource: "customer",
    group: VendorPermissionGroup.CUSTOMERS,
    label: "Customers",
    operations: [READ],
    sensitive: "Personal data",
  },
  // Marketing
  {
    resource: "promotion",
    group: VendorPermissionGroup.MARKETING,
    label: "Promotions",
    operations: CRUD,
  },
  {
    resource: "campaign",
    group: VendorPermissionGroup.MARKETING,
    label: "Campaigns",
    operations: CRUD,
  },
  {
    resource: "sale",
    group: VendorPermissionGroup.MARKETING,
    label: "Sales",
    operations: CRUD,
    description: "Discounts on chosen products for a period",
  },
  {
    resource: "refill_reminder",
    group: VendorPermissionGroup.MARKETING,
    label: "Refill reminders",
    operations: [READ, UPDATE, DELETE],
    feature: StoreFeatureKey.REFILL_REMINDERS,
  },
  // Settings
  {
    resource: "seller",
    group: VendorPermissionGroup.SETTINGS,
    label: "Store details",
    operations: [READ, UPDATE],
  },
  {
    resource: "seller_member",
    group: VendorPermissionGroup.SETTINGS,
    label: "Users and roles",
    operations: CRUD,
    sensitive: "Controls access",
  },
  {
    resource: "location",
    group: VendorPermissionGroup.SETTINGS,
    label: "Locations",
    operations: CRUD,
  },
  {
    resource: "shipping",
    group: VendorPermissionGroup.SETTINGS,
    label: "Shipping",
    operations: CRUD,
  },
  {
    resource: "integration",
    group: VendorPermissionGroup.SETTINGS,
    label: "Integrations",
    operations: [READ, UPDATE, DELETE],
    feature: StoreFeatureKey.ERP_INTEGRATIONS,
    sensitive: "POS keys",
  },
  {
    resource: "payment_gateway",
    group: VendorPermissionGroup.SETTINGS,
    label: "Payment gateways",
    operations: [READ, UPDATE, DELETE],
    sensitive: "Payment keys",
  },
  {
    resource: "storefront_navigation",
    group: VendorPermissionGroup.SETTINGS,
    label: "Navigation menu",
    operations: [READ, UPDATE],
    feature: StoreFeatureKey.MEGA_MENU,
  },
  {
    resource: "storefront_page",
    group: VendorPermissionGroup.SETTINGS,
    label: "Pages",
    operations: [READ, UPDATE],
    feature: StoreFeatureKey.HOME_BUILDER,
  },
  {
    resource: "search",
    group: VendorPermissionGroup.SETTINGS,
    label: "Search",
    operations: [READ, UPDATE, DELETE],
  },
  {
    resource: "payout",
    group: VendorPermissionGroup.SETTINGS,
    label: "Payouts",
    operations: [READ, UPDATE],
    sensitive: "Bank details",
  },
]

export const vendorPermissionKey = (
  resource: string,
  operation: VendorPermissionOperation | string
): string => `${resource}:${operation}`

const AREA_BY_RESOURCE = new Map(
  VENDOR_PERMISSION_AREAS.map((area) => [area.resource, area])
)

export const getVendorPermissionArea = (
  resource: string
): VendorPermissionArea | undefined => AREA_BY_RESOURCE.get(resource)

export const vendorAreaOperations = (
  area: VendorPermissionArea
): VendorPermissionOperation[] => [
  ...area.operations,
  ...(area.extras ?? []).map((extra) => extra.operation),
]

export const ALL_VENDOR_PERMISSION_KEYS: string[] = VENDOR_PERMISSION_AREAS.flatMap(
  (area) =>
    vendorAreaOperations(area).map((operation) =>
      vendorPermissionKey(area.resource, operation)
    )
)

const ALL_KEYS = new Set(ALL_VENDOR_PERMISSION_KEYS)

export const isVendorPermissionKey = (key: string): boolean => ALL_KEYS.has(key)

/** True when the store has the area of this resource (no feature, or feature on). */
export const isVendorResourceEnabled = (
  resource: string,
  features: Partial<StoreFeatureMap>
): boolean => {
  const area = AREA_BY_RESOURCE.get(resource)
  if (!area?.feature) {
    return true
  }
  return features[area.feature] === true
}

/** Every non-read action needs read on the same area. */
export const expandImpliedVendorPermissions = (keys: string[]): string[] => {
  const result = new Set<string>()
  for (const key of keys) {
    if (!ALL_KEYS.has(key)) {
      continue
    }
    result.add(key)
    const [resource, operation] = key.split(":")
    const area = AREA_BY_RESOURCE.get(resource)
    if (operation !== READ && area?.operations.includes(READ)) {
      result.add(vendorPermissionKey(resource, READ))
    }
  }
  return ALL_VENDOR_PERMISSION_KEYS.filter((key) => result.has(key))
}

const areaKeys = (
  resource: string,
  operations?: VendorPermissionOperation[]
): string[] => {
  const area = AREA_BY_RESOURCE.get(resource)
  if (!area) {
    return []
  }
  return (operations ?? vendorAreaOperations(area)).map((operation) =>
    vendorPermissionKey(resource, operation)
  )
}

/**
 * Permissions of the built-in roles. Seller Administration holds every
 * permission (`*`); the others are fixed sets, reconciled at startup.
 */
export const SELLER_ROLE_PERMISSIONS: Record<SellerRole, "*" | string[]> = {
  [SellerRole.SELLER_ADMINISTRATION]: "*",
  [SellerRole.ORDER_MANAGEMENT]: expandImpliedVendorPermissions([
    ...areaKeys("order", [READ, UPDATE, FULFILL, CANCEL, COLLECT_PAYMENT, MOVE_BRANCH]),
    ...areaKeys("return"),
    ...areaKeys("delivery_slot"),
    ...areaKeys("delivery_charge", [READ]),
    ...areaKeys("customer"),
    ...areaKeys("product", [READ]),
    ...areaKeys("inventory", [READ]),
    ...areaKeys("location", [READ]),
  ]),
  [SellerRole.INVENTORY_MANAGEMENT]: expandImpliedVendorPermissions([
    ...areaKeys("product"),
    ...areaKeys("sale_rule"),
    ...areaKeys("category"),
    ...areaKeys("brand"),
    ...areaKeys("inventory"),
    ...areaKeys("price_list"),
    ...areaKeys("location", [READ]),
  ]),
  [SellerRole.ACCOUNTING]: expandImpliedVendorPermissions([
    ...areaKeys("order", [READ, REFUND, COLLECT_PAYMENT]),
    ...areaKeys("return", [READ]),
    ...areaKeys("customer"),
    ...areaKeys("payout"),
    ...areaKeys("seller", [READ]),
  ]),
  [SellerRole.SUPPORT]: expandImpliedVendorPermissions([
    ...areaKeys("order", [READ]),
    ...areaKeys("return", [READ, CREATE]),
    ...areaKeys("customer"),
    ...areaKeys("product", [READ]),
    ...areaKeys("refill_reminder", [READ]),
  ]),
}
