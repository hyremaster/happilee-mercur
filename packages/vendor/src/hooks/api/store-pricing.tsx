import type {
  SaleRule,
  SaleVariantLine,
  VendorProductPricingResponse,
  VendorSaleDTO,
  VendorSetProductPricingInput,
} from "@mercurjs/types"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"

import { fetchQuery } from "../../lib/client"
import { queryClient } from "../../lib/query-client"
import { productsQueryKeys } from "./products"

const PRICING_KEY = ["vendor-product-pricing"] as const
const SALES_KEY = ["vendor-sales"] as const

export type SaleInput = {
  title: string
  description?: string | null
  status: "active" | "draft"
  starts_at: string | null
  ends_at: string | null
  customer_group_ids: string[]
  rule: SaleRule
  product_ids: string[]
}

export type SalePreviewResponse = { lines: SaleVariantLine[]; lowered_count: number; saved_count: number; currency_code: string }

const refreshPricing = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: PRICING_KEY }),
    queryClient.invalidateQueries({ queryKey: SALES_KEY }),
    queryClient.invalidateQueries({ queryKey: productsQueryKeys.all }),
  ])

/** Each variant's MRP, the store's selling price, the POS price, sales, and what shoppers pay. */
export const useProductPricing = (productId: string) =>
  useQuery({
    queryKey: [...PRICING_KEY, productId],
    queryFn: async () =>
      (await fetchQuery(`/vendor/products/${productId}/pricing`, { method: "GET" })) as VendorProductPricingResponse,
  })

export const useSetProductPricing = (productId: string) =>
  useMutation({
    mutationFn: async (body: VendorSetProductPricingInput) =>
      (await fetchQuery(`/vendor/products/${productId}/pricing`, { method: "POST", body })) as VendorProductPricingResponse,
    onSuccess: () => void refreshPricing(),
  })

/** Sets selling prices for a product just made (its id is only known after creation). */
export const setProductPricing = (productId: string, body: VendorSetProductPricingInput) =>
  fetchQuery(`/vendor/products/${productId}/pricing`, { method: "POST", body }).then(async (res) => {
    await refreshPricing()
    return res as VendorProductPricingResponse
  })

export const useSales = () =>
  useQuery({
    queryKey: [...SALES_KEY, "list"],
    queryFn: async () => (await fetchQuery("/vendor/sales", { method: "GET" })) as { sales: VendorSaleDTO[]; count: number; currency_code: string },
  })

export const useSale = (id: string) =>
  useQuery({
    queryKey: [...SALES_KEY, "detail", id],
    queryFn: async () => (await fetchQuery(`/vendor/sales/${id}`, { method: "GET" })) as { sale: VendorSaleDTO; lines: SaleVariantLine[]; currency_code: string },
    enabled: !!id,
  })

/** What a sale would do, without saving. Re-runs as the rule or products change. */
export const useSalePreview = (input: { rule: SaleRule | null; product_ids: string[]; exclude_price_list_id?: string | null }) =>
  useQuery({
    queryKey: [...SALES_KEY, "preview", input],
    queryFn: async () =>
      (await fetchQuery("/vendor/sale-preview", { method: "POST", body: input })) as SalePreviewResponse,
    enabled: !!input.rule && input.product_ids.length > 0,
    placeholderData: keepPreviousData,
  })

export const useCreateSale = () =>
  useMutation({
    mutationFn: async (body: SaleInput) => (await fetchQuery("/vendor/sales", { method: "POST", body })) as { sale: VendorSaleDTO },
    onSuccess: () => void refreshPricing(),
  })

export const useUpdateSale = (id: string) =>
  useMutation({
    mutationFn: async (body: Partial<SaleInput>) =>
      (await fetchQuery(`/vendor/sales/${id}`, { method: "POST", body })) as { sale: VendorSaleDTO },
    onSuccess: () => void refreshPricing(),
  })

export const useDeleteSale = () =>
  useMutation({
    mutationFn: async (id: string) => fetchQuery(`/vendor/sales/${id}`, { method: "DELETE" }),
    onSuccess: () => void refreshPricing(),
  })

export const useDuplicateSale = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await fetchQuery(`/vendor/sales/${id}/duplicate`, { method: "POST", body: {} })) as { sale: VendorSaleDTO },
    onSuccess: () => void refreshPricing(),
  })

export const useEndSale = () =>
  useMutation({
    mutationFn: async (id: string) => (await fetchQuery(`/vendor/sales/${id}/end`, { method: "POST", body: {} })) as { sale: VendorSaleDTO },
    onSuccess: () => void refreshPricing(),
  })
