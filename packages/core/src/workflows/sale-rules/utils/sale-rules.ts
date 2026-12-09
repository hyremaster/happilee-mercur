import type { ProductSaleRules, ProductSaleRuleValues } from "@mercurjs/types"

/**
 * Product sale rules (D-025): quantity limits and return terms.
 *
 * - `metadata.integration.sale_rules`: what a catalogue provider reported,
 *   written by the sync only.
 * - `metadata.sale_rules`: the store's overrides, set in the vendor panel.
 *   Each override wins over the synced value of the same rule.
 */

export const SALE_RULE_KEYS = [
  "min_order_qty",
  "max_order_qty",
  "is_returnable",
  "return_days",
  "is_cancellable",
] as const satisfies readonly (keyof ProductSaleRules)[]

export const EMPTY_SALE_RULES: ProductSaleRules = {
  min_order_qty: null,
  max_order_qty: null,
  is_returnable: null,
  return_days: null,
  is_cancellable: null,
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const positiveInt = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 ? value : undefined

/**
 * The valid rules in a stored value. Anything malformed (metadata can be
 * written through the generic product update too) is ignored.
 */
export function readSaleRuleValues(value: unknown): ProductSaleRuleValues {
  if (!isRecord(value)) {
    return {}
  }
  const rules: ProductSaleRuleValues = {}
  const min = positiveInt(value.min_order_qty)
  if (min !== undefined) {
    rules.min_order_qty = min
  }
  const max = positiveInt(value.max_order_qty)
  if (max !== undefined) {
    rules.max_order_qty = max
  }
  if (typeof value.is_returnable === "boolean") {
    rules.is_returnable = value.is_returnable
  }
  if (typeof value.return_days === "number" && Number.isInteger(value.return_days) && value.return_days >= 0) {
    rules.return_days = value.return_days
  }
  if (typeof value.is_cancellable === "boolean") {
    rules.is_cancellable = value.is_cancellable
  }
  return rules
}

export type ResolvedSaleRules = {
  /** What applies: overrides, then synced values; at least 1 unit per order. */
  effective: ProductSaleRules
  synced: ProductSaleRules
  overrides: ProductSaleRules
}

const complete = (values: ProductSaleRuleValues): ProductSaleRules => ({ ...EMPTY_SALE_RULES, ...values })

export function resolveSaleRules(metadata: Record<string, unknown> | null | undefined): ResolvedSaleRules {
  const integration = isRecord(metadata?.integration) ? metadata?.integration : undefined
  const synced = readSaleRuleValues(integration?.sale_rules)
  const overrides = readSaleRuleValues(metadata?.sale_rules)
  const effective = complete({ ...synced, ...overrides })
  return {
    effective: { ...effective, min_order_qty: effective.min_order_qty ?? 1 },
    synced: complete(synced),
    overrides: complete(overrides),
  }
}

/** Same rules, whatever the key order. */
export function sameSaleRuleValues(a: ProductSaleRuleValues | undefined, b: ProductSaleRuleValues | undefined) {
  return SALE_RULE_KEYS.every((key) => (a?.[key] ?? null) === (b?.[key] ?? null))
}
