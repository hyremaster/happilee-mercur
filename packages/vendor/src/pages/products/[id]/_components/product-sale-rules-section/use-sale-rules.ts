import { useMutation, useQuery } from "@tanstack/react-query";

import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

/** Quantity limits and return terms of a product; null means no rule. */
export type SaleRules = {
  min_order_qty: number | null;
  max_order_qty: number | null;
  is_returnable: boolean | null;
  return_days: number | null;
  is_cancellable: boolean | null;
};

export type ResolvedSaleRules = {
  effective: SaleRules;
  synced: SaleRules;
  overrides: SaleRules;
};

export const SALE_RULE_KEYS = [
  "min_order_qty",
  "max_order_qty",
  "is_returnable",
  "return_days",
  "is_cancellable",
] as const;

const saleRulesKey = (productId: string) => ["product-sale-rules", productId];

export const useProductSaleRules = (productId: string) =>
  useQuery({
    queryKey: saleRulesKey(productId),
    queryFn: async () =>
      (
        (await fetchQuery(`/vendor/products/${productId}/sale-rules`, {
          method: "GET",
        })) as { sale_rules: ResolvedSaleRules }
      ).sale_rules,
  });

/** Set the store's overrides; null clears one back to the synced value. */
export const useUpdateProductSaleRules = (productId: string) =>
  useMutation({
    mutationFn: async (overrides: SaleRules) =>
      (
        (await fetchQuery(`/vendor/products/${productId}/sale-rules`, {
          method: "POST",
          body: overrides,
        })) as { sale_rules: ResolvedSaleRules }
      ).sale_rules,
    onSuccess: (data) => {
      queryClient.setQueryData(saleRulesKey(productId), data);
    },
  });
