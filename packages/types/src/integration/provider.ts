import {
  ExternalItem,
  ExternalSale,
  ExternalItemPrice,
  ExternalLocation,
  ExternalStockLevel,
  IntegrationEligibilityRule,
  IntegrationPage,
  IntegrationPageRequest,
  IntegrationProviderDefinition,
  IntegrationSalesRequest,
  IntegrationTestResult,
  IntegrationValues,
  MessagingBroadcast,
  MessagingBroadcastResult,
  MessagingDeliveryStatus,
  MessagingEvent,
  MessagingSendResult,
  MessagingTemplateMessage,
} from "./common"
import type { ProductSaleRuleValues } from "../marketplace/sale-rules"

export interface IntegrationConnectionInput {
  /** Decrypted credentials (never masked). */
  credentials: IntegrationValues
  settings: IntegrationValues
}

/**
 * Contract every integration provider implements. Providers are classes with
 * a static `identifier`, packaged with `ModuleProvider("integration", { services })`
 * and registered in medusa-config under the `integration` module.
 */
/**
 * How an item is dosed, so a billed quantity can be turned into days of use.
 * `tablet`: the quantity counts single tablets or capsules. `inhaler_capsule`:
 * dry-powder capsules sold in packs (a small quantity counts packs).
 * `insulin`: the quantity counts pens, cartridges or vials.
 */
export type IntegrationItemDoseForm =
  | { kind: "tablet" }
  | { kind: "inhaler_capsule"; doses_per_pack: number }
  | { kind: "insulin"; units_per_pack: number }

export interface IIntegrationProvider {
  getDefinition(): IntegrationProviderDefinition

  /**
   * Provider-specific validation beyond the generic field checks (required,
   * type). Throw a MedusaError (INVALID_DATA) to reject. Must not call the
   * external system.
   */
  validate?(input: IntegrationConnectionInput): Promise<void>

  /**
   * Check the credentials against the external system. Implementations must
   * only perform read-only calls.
   */
  testConnection(
    input: IntegrationConnectionInput
  ): Promise<IntegrationTestResult>

  /**
   * Optional (capability `locations`): every outlet / warehouse in the
   * external system, active or not. Read-only. Throw on failure; the sync
   * records the error and changes nothing.
   */
  listLocations?(input: IntegrationConnectionInput): Promise<ExternalLocation[]>

  /**
   * Optional (capability `catalog`): one page of items changed since
   * `cursor` (all items when null), with their per-location data. Read-only.
   */
  listItems?(
    input: IntegrationConnectionInput,
    request: IntegrationPageRequest
  ): Promise<IntegrationPage<ExternalItem>>

  /** Optional (capability `prices`): one page of per-location prices changed since `cursor`. */
  listPrices?(
    input: IntegrationConnectionInput,
    request: IntegrationPageRequest
  ): Promise<IntegrationPage<ExternalItemPrice>>

  /**
   * Optional (capability `stock`): one page of a full stock snapshot. The
   * cursor is ignored; lots missing from a complete snapshot are set to 0.
   */
  listStock?(
    input: IntegrationConnectionInput,
    request: IntegrationPageRequest
  ): Promise<IntegrationPage<ExternalStockLevel>>

  /**
   * Optional (capability `sales`): one page of POS bills, either for one bill
   * date or changed since a cursor. Read-only. `max_cursor` is the highest
   * change marker on the page. Never return cost prices.
   */
  listSales?(
    input: IntegrationConnectionInput,
    request: IntegrationSalesRequest
  ): Promise<IntegrationPage<ExternalSale>>

  /**
   * Optional: attribute keys worth profiling in the catalogue summary
   * (e.g. ["Cat6", "Cat4", "itemTaxType"]); the first two are also crossed.
   */
  getCatalogProfileKeys?(): string[]

  /**
   * Optional: the eligibility rule for stores with no rule of their own.
   * Without one, every item of such a store stays blocked.
   */
  getDefaultEligibilityRule?(): IntegrationEligibilityRule | null

  /** Optional: the product attributes to show for a staged item. */
  getProductAttributes?(item: {
    manufacturer?: string | null
    attributes?: Record<string, unknown> | null
  }): { name: string; value: string }[]

  /**
   * Optional: quantity limits and return terms the provider reports for a
   * staged item. Only the rules it knows; the store can override each one.
   */
  getSaleRules?(item: { attributes?: Record<string, unknown> | null }): ProductSaleRuleValues

  /**
   * Optional: whether a staged item is a controlled medicine (narcotic or
   * psychiatric, or a scheduled drug that needs extra care), from the
   * provider's own codes. Refill reminders keep such items off unless a
   * pharmacist allows them.
   */
  getControlledClass?(item: {
    attributes?: Record<string, unknown> | null
  }): "narcotic_psychiatric" | "scheduled" | null

  /**
   * Optional: how an item is dosed (see `IntegrationItemDoseForm`), from the
   * provider's own categories and the item name. Null when unknown. Refill
   * reminders estimate a refill date from a single purchase only for items
   * with a dose form.
   */
  getDoseForm?(item: {
    name?: string | null
    attributes?: Record<string, unknown> | null
  }): IntegrationItemDoseForm | null

  /**
   * Optional (capability `messaging`): send a pre-approved template message.
   * Throw a `MessagingSendFailure` to say whether a retry may work.
   */
  sendTemplate?(
    input: IntegrationConnectionInput,
    message: MessagingTemplateMessage
  ): Promise<MessagingSendResult>

  /**
   * Optional (capability `messaging`): send one template to many recipients
   * as a single broadcast. Throw a `MessagingSendFailure`; with `retryable`
   * the caller retries later with the same `idempotency_key`, and with
   * `unknown_outcome` the broadcast may exist already.
   */
  sendBroadcast?(
    input: IntegrationConnectionInput,
    broadcast: MessagingBroadcast
  ): Promise<MessagingBroadcastResult>

  /**
   * Optional: a sent message's delivery status by the provider's message id.
   * `null` when the provider doesn't know it (yet).
   */
  getMessageStatus?(
    input: IntegrationConnectionInput,
    messageId: string
  ): Promise<MessagingDeliveryStatus | null>

  /**
   * Optional: read a callback the provider sent us (delivery statuses,
   * replies, account events). Throw when the request isn't genuine.
   */
  parseCallback?(
    input: IntegrationConnectionInput,
    request: { headers: Record<string, string | string[] | undefined>; raw_body: string }
  ): MessagingEvent[]

  /** Optional: the fields stores can write category rules on. */
  getCategoryRuleFields?(): { key: string; label: string }[]
}
