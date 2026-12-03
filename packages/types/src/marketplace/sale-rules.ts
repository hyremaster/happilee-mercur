/**
 * Quantity limits and return terms of a product (FR-CART-004, FR-RET-001).
 * Null means the product has no such rule.
 */
export interface ProductSaleRules {
  /** Fewest units of the product one order may hold. */
  min_order_qty: number | null
  /** Most units of the product one order may hold, all variants together. */
  max_order_qty: number | null
  is_returnable: boolean | null
  /** Days after delivery a return is accepted. */
  return_days: number | null
  is_cancellable: boolean | null
}

/** Only the rules that are set, as a provider reports them or a store overrides them. */
export type ProductSaleRuleValues = {
  [K in keyof ProductSaleRules]?: NonNullable<ProductSaleRules[K]>
}
