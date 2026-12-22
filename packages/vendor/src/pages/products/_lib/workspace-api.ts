import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  AttributeLibraryEntry,
  ProductOverviewSort,
  ProductOverviewView,
  VendorAttributeLibraryResponse,
  VendorProductBatchAction,
  VendorProductBatchResponse,
  VendorProductOverviewCountsResponse,
  VendorProductOverviewDetailResponse,
  VendorProductOverviewRowsResponse,
} from "@mercurjs/types";

import { productsQueryKeys } from "@hooks/api/products";
import { fetchQuery, uploadFilesQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

export type OverviewParams = {
  view: ProductOverviewView;
  q: string;
  brand_id: string;
  category_id: string;
  source: "" | "synced" | "manual";
  sort: ProductOverviewSort;
  limit: number;
  offset: number;
};

const overviewKey = [...productsQueryKeys.all, "overview"] as const;
const libraryKey = [...productsQueryKeys.all, "attribute-library"] as const;

const clean = (p: Partial<OverviewParams>): Record<string, string | number> =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v !== "" && v !== undefined && v !== "all")) as Record<string, string | number>;

/** One page of products. */
export const useProductOverview = (params: OverviewParams) =>
  useQuery({
    queryKey: [...overviewKey, params],
    queryFn: async () => (await fetchQuery("/vendor/product-overview", { method: "GET", query: { ...clean(params), part: "rows" } })) as VendorProductOverviewRowsResponse,
    placeholderData: (prev) => prev,
  });

/**
 * Tab counts and filter lists. They need the whole catalogue, so a page asks
 * for them only once its rows are in.
 */
export const useProductCounts = (enabled = true) =>
  useQuery({
    queryKey: [...overviewKey, "counts"],
    queryFn: async () => (await fetchQuery("/vendor/product-overview", { method: "GET", query: { part: "counts" } })) as VendorProductOverviewCountsResponse,
    enabled,
  });

export const useProductOverviewDetail = (id: string) =>
  useQuery({
    queryKey: [...overviewKey, "detail", id],
    queryFn: async () => (await fetchQuery(`/vendor/product-overview/${id}`, { method: "GET" })) as VendorProductOverviewDetailResponse,
  });

export const refreshProducts = () => queryClient.invalidateQueries({ queryKey: productsQueryKeys.all });

export const useProductBatch = () =>
  useMutation({
    mutationFn: async (body: { action: VendorProductBatchAction; product_ids: string[]; category_id?: string; brand_id?: string }) =>
      (await fetchQuery("/vendor/product-batch", { method: "POST", body })) as VendorProductBatchResponse,
    onSuccess: () => refreshProducts(),
  });

/** Upload photos and add them to a product, keeping the ones it has. */
export const addProductPhotos = async (productId: string, files: File[], existing: string[]): Promise<string[]> => {
  const uploaded = (await uploadFilesQuery(files.map((file) => ({ file })))) as { files?: { url: string }[] } | null;
  const urls = (uploaded?.files ?? []).map((f) => f.url);
  if (!urls.length) throw new Error("upload_failed");
  const all = [...existing, ...urls];
  await fetchQuery(`/vendor/products/${productId}`, {
    method: "POST",
    body: { images: all.map((url) => ({ url })), ...(existing.length ? {} : { thumbnail: all[0] }) },
  });
  return urls;
};

export const updateProduct = (productId: string, body: Record<string, unknown>) =>
  fetchQuery(`/vendor/products/${productId}`, { method: "POST", body });

export const setProductBrand = (productId: string, brandId: string) =>
  fetchQuery(`/vendor/brands/${brandId}/products`, { method: "POST", body: { add: [productId], remove: [] } });

export type Option = { id: string; name: string };

export const useCategoryOptions = () =>
  useQuery({
    queryKey: [...productsQueryKeys.all, "category-options"],
    queryFn: async () => {
      const res = (await fetchQuery("/vendor/product-categories", { method: "GET", query: { limit: 500, fields: "id,name" } })) as { product_categories: Option[] };
      return [...res.product_categories].sort((a, b) => a.name.localeCompare(b.name));
    },
    staleTime: 60_000,
  });

export const useBrandOptions = () =>
  useQuery({
    queryKey: [...productsQueryKeys.all, "brand-options"],
    queryFn: async () => {
      const res = (await fetchQuery("/vendor/brands", { method: "GET", query: { limit: 500 } })) as { brands: Option[] };
      return [...res.brands].sort((a, b) => a.name.localeCompare(b.name));
    },
    staleTime: 60_000,
  });

export const useAttributeLibrary = () =>
  useQuery({
    queryKey: libraryKey,
    queryFn: async () => ((await fetchQuery("/vendor/attribute-library", { method: "GET" })) as VendorAttributeLibraryResponse).attributes,
  });

export type AttributeDraft = {
  name: string;
  ui_component: string;
  values: string[];
  product_category_ids: string[];
  is_required: boolean;
  is_filterable: boolean;
  unit?: string;
};

export const useSaveAttribute = () =>
  useMutation({
    mutationFn: async ({ id, draft }: { id?: string; draft: AttributeDraft }) =>
      id
        ? fetchQuery(`/vendor/attributes/${id}`, { method: "POST", body: { name: draft.name, values: draft.values, product_category_ids: draft.product_category_ids, is_required: draft.is_required, is_filterable: draft.is_filterable, ...(draft.unit ? { unit: draft.unit } : {}) } })
        : fetchQuery("/vendor/attributes", { method: "POST", body: draft }),
    onSuccess: () => refreshProducts(),
  });

export const useDeleteAttribute = () =>
  useMutation({
    mutationFn: async (id: string) => fetchQuery(`/vendor/attributes/${id}`, { method: "DELETE" }),
    onSuccess: () => refreshProducts(),
  });

export type { AttributeLibraryEntry };
