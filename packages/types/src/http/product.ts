import {
  PaginatedResponse,
  ProductDTO,
  ProductVariantDTO,
  SalesChannelDTO,
} from "@medusajs/types"

export interface VendorProductResponse {
  /**
   * The product's details.
   */
  product: ProductDTO
}

export type VendorProductListResponse = PaginatedResponse<{
  /**
   * The list of products.
   */
  products: ProductDTO[]
}>

export interface VendorProductVariantResponse {
  /**
   * The product variant's details.
   */
  variant: ProductVariantDTO
}

export type VendorProductVariantListResponse = PaginatedResponse<{
  /**
   * The list of product variants.
   */
  variants: ProductVariantDTO[]
}>

export interface VendorDeleteResponse {
  /**
   * The ID of the deleted resource.
   */
  id: string
  /**
   * The type of the deleted resource.
   */
  object: string
  /**
   * Whether the resource was deleted.
   */
  deleted: boolean
}

export interface VendorBatchProductUpdate {
  id: string
  title?: string
  status?: "draft" | "published"
  discountable?: boolean
}

export interface VendorBatchProductNotice {
  id: string
  title: string
  /** What the product still needs before it can go on the store. */
  missing: import("../product-overview").ProductRequiredCheck[]
}

export interface VendorBatchUpdateProductsResponse {
  /** Products that were changed. */
  updated: string[]
  /** Products left off the store because they miss something they need. */
  not_ready: VendorBatchProductNotice[]
}

export interface VendorProduct extends ProductDTO {
  sales_channels?: SalesChannelDTO[];
  informational_attributes?: import("../attribute").InformationalAttributeDTO[];
  variation_attributes?: import("../attribute").InformationalAttributeDTO[];
}