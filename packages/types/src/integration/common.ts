/**
 * Store integrations: per-store connections to third-party systems
 * (POS/ERP, logistics, messaging, …). Each external system is implemented as a
 * provider of the `integration` module and registered in medusa-config, the
 * same way payment and payout providers are. Nothing here is specific to one
 * vendor; the vendor UI renders its forms from the provider's field
 * descriptors.
 */

export enum IntegrationCategory {
  POS_ERP = "pos_erp",
  LOGISTICS = "logistics",
  MESSAGING = "messaging",
  MARKETING = "marketing",
  OTHER = "other",
}

export enum StoreIntegrationStatus {
  /** Saved but never tested, or credentials changed since the last test. */
  UNTESTED = "untested",
  CONNECTED = "connected",
  ERROR = "error",
}

export type IntegrationFieldType =
  | "text"
  | "url"
  | "secret"
  | "number"
  | "boolean"
  | "select"

export interface IntegrationFieldOption {
  value: string
  label: string
}

/** Describes one form field; the vendor UI renders forms from these. */
export interface IntegrationFieldDefinition {
  key: string
  label: string
  type: IntegrationFieldType
  required?: boolean
  placeholder?: string
  help_text?: string
  /** Only for `select` fields. */
  options?: IntegrationFieldOption[]
  default_value?: string | number | boolean
}

export interface IntegrationProviderDefinition {
  title: string
  description: string
  category: IntegrationCategory
  logo_url?: string
  docs_url?: string
  /** Stored encrypted. `secret` fields are never returned unmasked. */
  credential_fields: IntegrationFieldDefinition[]
  /** Non-secret configuration, stored as plain JSON. */
  setting_fields?: IntegrationFieldDefinition[]
}

export type IntegrationValue = string | number | boolean | null

export type IntegrationValues = Record<string, IntegrationValue>

/** Optional abilities a provider implements beyond connecting. */
export enum IntegrationCapability {
  /** `listLocations`: outlets/warehouses that map to our stock locations. */
  LOCATIONS = "locations",
  /** `listItems`: product/item master, with per-location item data. */
  CATALOG = "catalog",
  /** `listPrices`: per-location prices. */
  PRICES = "prices",
  /** `listStock`: stock levels per item × location × lot. */
  STOCK = "stock",
  /** `listSales`: walk-in / POS bills with their lines. */
  SALES = "sales",
  /** `sendTemplate` (+ optional `parseCallback`): business messages, e.g. WhatsApp templates. */
  MESSAGING = "messaging",
}

/** A pre-approved template message to one recipient. */
export interface MessagingTemplateMessage {
  /** E.164 phone number. */
  to: string
  template: string
  language: string
  /** Values for the template's named placeholders (also in placeholder order). */
  params: { name: string; value: string }[]
  /** The recipient's name, for providers that keep contacts. */
  contact_name?: string
  /** Quick-reply buttons; `payload` comes back in the reply event. */
  buttons?: { id: string; payload: string }[]
}

export interface MessagingSendResult {
  message_id: string
}

/** One recipient of a broadcast, with that recipient's own template values. */
export interface MessagingBroadcastRecipient {
  /** E.164 phone number. One recipient per number. */
  to: string
  /** Values for the template's named placeholders. */
  params: { name: string; value: string }[]
  /** The recipient's name, for providers that keep contacts. */
  contact_name?: string
}

/**
 * One template sent to many recipients as a single broadcast, which the
 * provider shows in its own broadcast list with delivery stats.
 */
export interface MessagingBroadcast {
  /** The broadcast's name in the provider's broadcast list. */
  name: string
  template: string
  language: string
  /**
   * Retrying with the same key never sends twice: the provider returns the
   * first result instead.
   */
  idempotency_key: string
  recipients: MessagingBroadcastRecipient[]
  /** Comma-separated contact tags, for providers that keep contacts. */
  tags?: string
  /**
   * Template categories the broadcast may go out as (e.g. `["UTILITY"]`). A
   * provider that can tell refuses the broadcast when the template's current
   * category isn't listed, with `halt` and `template_category`.
   */
  allowed_categories?: string[]
}

export interface MessagingBroadcastResult {
  /** Null when the provider refused every recipient and made no broadcast. */
  broadcast_id: string | null
  /** Recipients the provider refused, with its reason. Everyone else was accepted. */
  failed: { to: string; reason: string }[]
}

/**
 * A provider's send failure. `retryable`: network, 5xx or rate limit, worth
 * trying again later. `unreachable`: the number can't receive messages.
 */
export interface MessagingSendFailure extends Error {
  retryable?: boolean
  unreachable?: boolean
  /**
   * The request reached the provider but no answer came back (e.g. a
   * timeout): the message may well have been sent. Never resend
   * automatically; the provider has no way to drop a duplicate.
   */
  unknown_outcome?: boolean
  /** An account problem (template, credit, access): stop sending until someone fixes it. */
  halt?: boolean
  /**
   * Broadcasts only: the provider created this broadcast even though the
   * request failed, so it may be sending. Never resend.
   */
  broadcast_id?: string
  /** Broadcasts only: refused because the template is now this category (see `allowed_categories`). */
  template_category?: string
}

export type MessagingDeliveryStatus = "sent" | "delivered" | "read" | "failed"

/** What a provider's callback reports. */
export type MessagingEvent =
  | {
      type: "status"
      message_id: string
      status: MessagingDeliveryStatus
      error_code?: string | null
      /** The number can't receive messages (failed only). */
      unreachable?: boolean
    }
  | {
      type: "reply"
      /** E.164 phone number of the sender. */
      from: string
      /** A quick-reply button's payload. */
      payload?: string | null
      text?: string | null
    }
  | {
      type: "account"
      /** Sending must stop (e.g. template paused or quality rating dropped). */
      halted: boolean
      reason?: string | null
    }

export interface IntegrationProviderDTO extends IntegrationProviderDefinition {
  /** The provider id from medusa-config (`providers: [{ resolve, id }]`). */
  id: string
  capabilities: IntegrationCapability[]
}

export interface StoreIntegrationDTO {
  id: string
  seller_id: string
  provider_id: string
  label: string | null
  is_enabled: boolean
  status: StoreIntegrationStatus
  /** Secret fields are masked (e.g. `••••a1b2`); other fields are plain. */
  credentials: IntegrationValues
  settings: IntegrationValues
  last_checked_at: Date | null
  last_error: string | null
  updated_by: string | null
  metadata: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
}

export interface IntegrationTestResult {
  ok: boolean
  message: string
  details?: Record<string, unknown>
}

export interface StoreIntegrationListItem {
  provider: IntegrationProviderDTO
  /** `null` when the store has not connected this provider. */
  connection: StoreIntegrationDTO | null
}

export interface UpsertStoreIntegrationDTO {
  seller_id: string
  provider_id: string
  label?: string | null
  is_enabled?: boolean
  /** Masked secret values mean "keep the stored value". */
  credentials?: IntegrationValues
  settings?: IntegrationValues
  actor_id?: string | null
}

/** A place in the external system (outlet, warehouse, hub) as a provider reports it. */
export interface ExternalLocation {
  /** Stable id in the external system, e.g. GoFrugal outletId. */
  external_id: string
  name: string
  code?: string | null
  address?: string | null
  city?: string | null
  /** Whether the external system reports it as active. */
  is_active: boolean
  raw?: Record<string, unknown> | null
}

export enum IntegrationLocationStatus {
  ACTIVE = "active",
  /** Reported inactive by the provider, or missing from its latest list. */
  INACTIVE = "inactive",
}

export interface IntegrationLocationDTO {
  id: string
  seller_id: string
  provider_id: string
  external_id: string
  name: string
  code: string | null
  address: string | null
  city: string | null
  status: IntegrationLocationStatus
  /** Mapped branch (stock location); null = not mapped. */
  stock_location_id: string | null
  stock_location: { id: string; name: string } | null
  last_seen_at: Date | null
  created_at: Date
  updated_at: Date
}

export enum IntegrationSyncStream {
  LOCATIONS = "locations",
  ITEMS = "items",
  PRICES = "prices",
  STOCK = "stock",
  /** Staged items into products. Uses staged data only; never calls the provider. */
  PRODUCTS = "products",
  /** Staged stock into inventory levels. Uses staged data only; never calls the provider. */
  INVENTORY = "inventory",
  /**
   * Nightly check of Medusa inventory levels against staged stock; corrects
   * drift and reports it. Uses staged data only; never calls the provider.
   */
  RECONCILE = "reconcile",
  /** POS bills changed since the last run (provider change cursor). */
  SALES = "sales",
  /** Nightly re-pull of the last few bill dates (late corrections). */
  SALES_RESYNC = "sales_resync",
  /** Manual, resumable pull of a bill date range (first load). */
  SALES_BACKFILL = "sales_backfill",
}

export enum IntegrationSyncTrigger {
  MANUAL = "manual",
  SCHEDULE = "schedule",
  CONNECT = "connect",
}

export enum IntegrationSyncRunStatus {
  RUNNING = "running",
  SUCCESS = "success",
  FAILED = "failed",
}

export interface IntegrationSyncRunDTO {
  id: string
  seller_id: string
  provider_id: string
  stream: IntegrationSyncStream
  trigger: IntegrationSyncTrigger
  status: IntegrationSyncRunStatus
  /** Stream-specific counts, e.g. { found, created, updated, deactivated }. */
  counts: Record<string, number> | null
  /** Stream-specific report; reconcile lists the largest stock drifts. */
  details: IntegrationSyncRunDetails | null
  error: string | null
  started_at: Date
  finished_at: Date | null
}

/** One item × branch whose Medusa stock differed from the provider's. */
export interface IntegrationStockDrift {
  item_external_id: string
  item_name: string | null
  sku: string | null
  location_name: string | null
  /** What the provider's stock says the branch should hold. */
  expected: number
  /** What Medusa held before the correction (0 when it had no level). */
  actual: number
}

export interface IntegrationSyncRunDetails {
  drifts?: IntegrationStockDrift[]
}

/** Flat attribute values a provider reports (categories, flags, codes). */
export type ExternalAttributes = Record<string, string | number | boolean | null>

/**
 * Item data that differs per external location (outlet), from the items feed.
 * Prices (MRP, sale price, tax) come from the prices stream instead, so the two
 * feeds never overwrite each other.
 */
export interface ExternalItemLocation {
  location_external_id: string
  /** Location-level code for the item, e.g. GoFrugal itemReferenceCode. */
  sku?: string | null
  is_online?: boolean | null
  buffer_qty?: number | null
  /** Online-only price set in the external system, if any. */
  special_price?: number | null
  attributes?: ExternalAttributes | null
  raw?: Record<string, unknown> | null
}

/** An item (product master row) as a provider reports it. */
export interface ExternalItem {
  /** Stable id in the external system, e.g. GoFrugal itemId. */
  external_id: string
  name: string
  sku?: string | null
  barcode?: string | null
  /** Provider status code as-is (e.g. GoFrugal "R"/"N"); not interpreted in staging. */
  status?: string | null
  manufacturer?: string | null
  tax_rate?: number | null
  hsn_code?: string | null
  attributes?: ExternalAttributes | null
  locations?: ExternalItemLocation[]
  raw?: Record<string, unknown> | null
}

/** A per-location price row. Identify the item by external id or by sku. */
export interface ExternalItemPrice {
  item_external_id?: string | null
  /** Used when the provider keys prices by a code instead of the item id. */
  item_sku?: string | null
  location_external_id: string
  mrp?: number | null
  sale_price?: number | null
  original_price?: number | null
  tax_rate?: number | null
  raw?: Record<string, unknown> | null
}

/** Stock for one item × location × lot. `lot_key` groups batches (GoFrugal: MRP). */
export interface ExternalStockLevel {
  item_external_id: string
  location_external_id: string
  lot_key: string
  quantity: number
  mrp?: number | null
  raw?: Record<string, unknown> | null
}

export interface IntegrationPageRequest {
  /** Delta cursor from the last successful run; null = full pull. */
  cursor: string | null
  /** 1-based page number. */
  page: number
}

export interface IntegrationPage<T> {
  rows: T[]
  /** Next page number, or null when this was the last page. */
  next_page: number | null
  /** Highest change cursor seen on this page (e.g. GoFrugal itemTimeStamp). */
  max_cursor?: string | null
}

/** What a POS document is. Providers map their own codes onto these. */
export enum ExternalSaleKind {
  SALE = "sale",
  RETURN = "return",
  CANCELLED = "cancelled",
}

/** One line of a POS bill. Quantities are in the units the POS billed. */
export interface ExternalSaleLine {
  /** Position on the bill (1-based), stable across re-pulls. */
  line_no: number
  item_external_id: string
  item_name?: string | null
  quantity: number
  /** Price per billed unit. */
  unit_price?: number | null
  mrp?: number | null
  /** Line total as billed. */
  amount?: number | null
  /** Provider codes worth keeping. Never cost prices or personal data. */
  attributes?: ExternalAttributes | null
}

/**
 * A POS bill as a provider reports it. Customer fields are raw; core
 * normalises the phone and decides what to keep (D-051).
 */
export interface ExternalSale {
  /** Stable across re-pulls and corrections, built by the provider. */
  external_id: string
  location_external_id: string
  /** Printed invoice number; may change when the POS corrects a series. */
  document_number?: string | null
  kind: ExternalSaleKind
  /** Bill date in the store's local time, `YYYY-MM-DD`. */
  bill_date: string
  /** When the bill was made, if known (ISO 8601). */
  billed_at?: string | null
  customer_code?: string | null
  customer_name?: string | null
  /** As typed at the counter; may be blank or free text. */
  customer_phone?: string | null
  total_amount?: number | null
  discount_amount?: number | null
  /** Provider change marker (e.g. last-modified time) for delta pulls. */
  cursor?: string | null
  attributes?: ExternalAttributes | null
  lines: ExternalSaleLine[]
}

/** One page of bills for one bill date, or changed since a cursor. */
export type IntegrationSalesRequest =
  | { date: string; page: number }
  | { cursor: string; page: number }

/** Walk-in sales coverage per day or location. Counts only, no personal data. */
export interface IntegrationSalesCoverageRow {
  bills: number
  /** Bills with a mobile number reminders could reach. */
  valid_phone: number
}

/** Coverage over staged POS bills, for the integration page. */
export interface IntegrationSalesSummaryDTO {
  /** Window the counts cover, ending today (India time). */
  days: number
  from_date: string
  bills: number
  valid_phone: number
  invalid_phone: number
  blank_phone: number
  first_bill_date: string | null
  last_bill_date: string | null
  by_location: (IntegrationSalesCoverageRow & {
    location_external_id: string
    /** The external location's name, when it is synced. */
    location_name: string | null
  })[]
  by_day: (IntegrationSalesCoverageRow & { bill_date: string })[]
  last_runs: Partial<Record<IntegrationSyncStream, IntegrationSyncRunDTO | null>>
}

export interface IntegrationCatalogCount {
  value: string | null
  count: number
}

export interface IntegrationCatalogAttributePairs {
  keys: [string, string]
  rows: { values: [string | null, string | null]; count: number }[]
}

/**
 * Which staged items may be sold online. An item is eligible only when every
 * attribute listed here has an allowed value; anything else is blocked.
 */
export interface IntegrationEligibilityRule {
  /** Attribute key → allowed values (exact match), e.g. { Cat4: ["3-Others"] }. */
  attributes_in: Record<string, string[]>
  /** Provider status codes that block an item. */
  status_not_in?: string[]
}

export interface IntegrationCatalogEligibility {
  eligible: number
  /** Evaluated and blocked; see `by_reason`. */
  ineligible: number
  /** Staged but not evaluated yet. Treated as not sellable. */
  not_evaluated: number
  /** `no_rule`, `inactive`, `status_excluded`, `missing:<key>` or `not_allowed:<key>`. */
  by_reason: IntegrationCatalogCount[]
}

export interface IntegrationCatalogProjection {
  /** Items that have a product. */
  products: number
  /** Items waiting for the next product sync. */
  pending: number
  /** Pending items whose last attempt failed. */
  failed: number
}

export interface IntegrationCatalogCategorisation {
  /** Items with a product that a category rule placed. */
  categorised: number
  /** Items with a product and no rule-set category. */
  uncategorised: number
}

export interface IntegrationCatalogPricing {
  /** Items with a synced price. */
  priced: number
  /** Items held back with no price because their provider data looks wrong. */
  held: number
}

/** Counts over staged catalogue data, used to decide sync rules on real data. */
export interface IntegrationCatalogSummaryDTO {
  items: number
  active_items: number
  item_locations: number
  stock_rows: number
  /** Item × location pairs with more than one in-stock lot price (MRP). */
  multi_lot_price_pairs: number
  /** Item × location pairs whose sale price is above the lowest in-stock lot MRP. */
  sale_price_above_min_lot_mrp: number
  /** Sum of (highest − lowest) in-stock lot MRP over multi-lot pairs. */
  lot_price_spread_total: number
  by_status: IntegrationCatalogCount[]
  /** Top values per attribute key requested by the provider (e.g. Cat4, Cat6, itemTaxType). */
  by_attribute: Record<string, IntegrationCatalogCount[]>
  /** Counts per combination of two attributes, e.g. Cat6 × Cat4. */
  attribute_pairs: IntegrationCatalogAttributePairs | null
  eligibility: IntegrationCatalogEligibility
  projection: IntegrationCatalogProjection
  pricing: IntegrationCatalogPricing
  categorisation: IntegrationCatalogCategorisation
  last_runs: Partial<Record<IntegrationSyncStream, IntegrationSyncRunDTO | null>>
}
