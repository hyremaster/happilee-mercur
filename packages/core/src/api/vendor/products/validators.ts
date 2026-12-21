import { ProductStatus } from "@medusajs/framework/utils"
import { z } from "zod"
import {
  createFindParams,
  createOperatorMap,
  createSelectParams,
  WithAdditionalData,
} from "@medusajs/medusa/api/utils/validators"
import { AdditionalData } from "@medusajs/framework/types"
import { AdminGetProductsParams } from "@medusajs/medusa/api/admin/products/validators"
import { AdminGetProductVariantsParams } from "@medusajs/medusa/api/admin/product-variants/validators"

const statusEnum = z.nativeEnum(ProductStatus)

export type VendorGetProductParamsType = z.infer<typeof VendorGetProductParams>
export const VendorGetProductParams = createSelectParams()

export type VendorGetProductVariantParamsType = z.infer<
  typeof VendorGetProductVariantParams
>
export const VendorGetProductVariantParams = createSelectParams()

export type VendorGetProductOptionParamsType = z.infer<
  typeof VendorGetProductOptionParams
>
export const VendorGetProductOptionParams = createSelectParams()

export type VendorGetProductsParamsType = z.infer<typeof VendorGetProductsParams>
export const VendorGetProductsParams = AdminGetProductsParams

export type VendorGetProductVariantsParamsType = z.infer<
  typeof VendorGetProductVariantsParams
>
export const VendorGetProductVariantsParams = AdminGetProductVariantsParams

export type VendorGetProductOptionsParamsType = z.infer<
  typeof VendorGetProductOptionsParams
>
export const VendorGetProductOptionsParams = createFindParams({
  offset: 0,
  limit: 50,
}).merge(
  z.object({
    q: z.string().optional(),
    id: z.union([z.string(), z.array(z.string())]).optional(),
    title: z.string().optional(),
    created_at: createOperatorMap().optional(),
    updated_at: createOperatorMap().optional(),
  })
)

export type VendorCreateVariantPriceType = z.infer<
  typeof VendorCreateVariantPrice
>
export const VendorCreateVariantPrice = z.object({
  currency_code: z.string(),
  amount: z.number(),
  min_quantity: z.number().nullish(),
  max_quantity: z.number().nullish(),
  rules: z.record(z.string(), z.string()).optional(),
})

export type VendorCreateProductOptionType = z.infer<typeof CreateProductOption> & AdditionalData
export const CreateProductOption = z.object({
  title: z.string(),
  values: z.array(z.string()),
})
export const VendorCreateProductOption = WithAdditionalData(CreateProductOption)

export type VendorUpdateProductOptionType = z.infer<typeof UpdateProductOption> & AdditionalData
export const UpdateProductOption = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  values: z.array(z.string()).optional(),
  convert_to_attribute: z.boolean().optional(),
})
export const VendorUpdateProductOption = WithAdditionalData(UpdateProductOption)

export type VendorCreateProductVariantType = z.infer<typeof CreateProductVariant> & AdditionalData
export const CreateProductVariant = z
  .object({
    title: z.string(),
    sku: z.string().optional(),
    ean: z.string().optional(),
    upc: z.string().optional(),
    barcode: z.string().optional(),
    hs_code: z.string().optional(),
    mid_code: z.string().optional(),
    allow_backorder: z.boolean().optional().default(false),
    manage_inventory: z.boolean().optional().default(true),
    variant_rank: z.number().optional(),
    weight: z.number().optional(),
    length: z.number().optional(),
    height: z.number().optional(),
    width: z.number().optional(),
    origin_country: z.string().optional(),
    material: z.string().optional(),
    metadata: z.record(z.unknown()).optional(),
    prices: z.array(VendorCreateVariantPrice),
    options: z.record(z.string()).optional(),
    inventory_items: z
      .array(
        z.object({
          inventory_item_id: z.string(),
          required_quantity: z.number(),
        })
      )
      .optional(),
  })
  .strict()
export const VendorCreateProductVariant = WithAdditionalData(CreateProductVariant)

export type VendorUpdateProductVariantType = z.infer<typeof UpdateProductVariant> & AdditionalData
export const UpdateProductVariant = z
  .object({
    id: z.string().optional(),
    title: z.string().optional(),
    prices: z.array(VendorCreateVariantPrice).optional(),
    sku: z.string().nullish(),
    ean: z.string().nullish(),
    upc: z.string().nullish(),
    barcode: z.string().nullish(),
    hs_code: z.string().nullish(),
    mid_code: z.string().nullish(),
    thumbnail: z.string().nullish(),
    allow_backorder: z.boolean().optional(),
    manage_inventory: z.boolean().optional(),
    variant_rank: z.number().optional(),
    weight: z.number().nullish(),
    length: z.number().nullish(),
    height: z.number().nullish(),
    width: z.number().nullish(),
    origin_country: z.string().nullish(),
    material: z.string().nullish(),
    metadata: z.record(z.unknown()).nullish(),
    options: z.record(z.string()).optional(),
  })
  .strict()
export const VendorUpdateProductVariant = WithAdditionalData(UpdateProductVariant)

const IdAssociation = z.object({
  id: z.string(),
})

export type VendorCreateProductType = z.infer<typeof CreateProduct> & AdditionalData
export const CreateProduct = z
  .object({
    title: z.string(),
    subtitle: z.string().optional(),
    description: z.string().optional(),
    is_giftcard: z.boolean().optional().default(false),
    discountable: z.boolean().optional().default(true),
    images: z.array(z.object({ url: z.string() })).optional(),
    thumbnail: z.string().optional(),
    handle: z.string().optional(),
    status: statusEnum.optional().default(ProductStatus.DRAFT),
    external_id: z.string().optional(),
    type_id: z.string().optional(),
    collection_id: z.string().optional(),
    categories: z.array(IdAssociation).optional(),
    tags: z.array(IdAssociation).optional(),
    options: z.array(CreateProductOption).optional(),
    variants: z.array(CreateProductVariant).optional(),
    sales_channels: z.array(z.object({ id: z.string() })).optional(),
    shipping_profile_id: z.string().optional(),
    weight: z.number().optional(),
    length: z.number().optional(),
    height: z.number().optional(),
    width: z.number().optional(),
    hs_code: z.string().optional(),
    mid_code: z.string().optional(),
    origin_country: z.string().optional(),
    material: z.string().optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .strict()
export const VendorCreateProduct = WithAdditionalData(CreateProduct)

export type VendorUpdateProductType = z.infer<typeof UpdateProduct> & AdditionalData
export const UpdateProduct = z
  .object({
    title: z.string().optional(),
    discountable: z.boolean().optional(),
    is_giftcard: z.boolean().optional(),
    options: z.array(UpdateProductOption).optional(),
    variants: z.array(UpdateProductVariant).optional(),
    status: statusEnum.optional(),
    subtitle: z.string().nullish(),
    description: z.string().nullish(),
    images: z
      .array(z.object({ id: z.string().optional(), url: z.string() }))
      .optional(),
    thumbnail: z.string().nullish(),
    handle: z.string().optional(),
    type_id: z.string().nullish(),
    external_id: z.string().nullish(),
    collection_id: z.string().nullish(),
    categories: z.array(IdAssociation).optional(),
    tags: z.array(IdAssociation).optional(),
    sales_channels: z.array(z.object({ id: z.string() })).optional(),
    shipping_profile_id: z.string().nullish(),
    weight: z.number().nullish(),
    length: z.number().nullish(),
    height: z.number().nullish(),
    width: z.number().nullish(),
    hs_code: z.string().nullish(),
    mid_code: z.string().nullish(),
    origin_country: z.string().nullish(),
    material: z.string().nullish(),
    metadata: z.record(z.unknown()).nullish(),
    additional_data: z.record(z.unknown()).nullish(),
  })
export const VendorUpdateProduct = WithAdditionalData(UpdateProduct)

export type VendorBatchUpdateProductsType = z.infer<typeof VendorBatchUpdateProducts>
export const VendorBatchUpdateProducts = z
  .object({
    update: z
      .array(
        z
          .object({
            id: z.string(),
            title: z.string().trim().min(1).optional(),
            status: z.enum([ProductStatus.DRAFT, ProductStatus.PUBLISHED]).optional(),
            discountable: z.boolean().optional(),
          })
          .strict()
      )
      .min(1)
      .max(200)
      .refine((items) => new Set(items.map((i) => i.id)).size === items.length, {
        message: "Each product can only be listed once",
      }),
  })
  .strict()

/* Attribute Inputs for Product Creation */

const AttributeUIComponentEnum = z.enum([
  "select",
  "multivalue",
  "unit",
  "toggle",
  "text_area",
  "color_picker",
])

export type AdminAttributeInputType = z.infer<typeof AdminAttributeInput>
export const AdminAttributeInput = z.object({
  attribute_id: z.string(),
  values: z.array(z.string()).min(1),
  use_for_variations: z.boolean(),
})

export type VendorAttributeInputType = z.infer<typeof VendorAttributeInput>
export const VendorAttributeInput = z.object({
  name: z.string().min(1),
  values: z.array(z.string()).min(1),
  use_for_variations: z.boolean(),
  ui_component: AttributeUIComponentEnum.optional(),
  extends_attribute_id: z.string().optional(),
})

export type ProductAttributesAdditionalDataType = z.infer<
  typeof ProductAttributesAdditionalData
>
export const ProductAttributesAdditionalData = z.object({
  admin_attributes: z.array(AdminAttributeInput).optional(),
  vendor_attributes: z.array(VendorAttributeInput).optional(),
})

/* Attribute Management Endpoints */

export type VendorAddProductAttributeType = z.infer<
  typeof VendorAddProductAttribute
>
export const VendorAddProductAttribute = z.object({
  attribute_id: z.string().optional(),
  name: z.string().optional(),
  values: z.array(z.string()).min(1),
  use_for_variations: z.boolean().optional().default(false),
  ui_component: AttributeUIComponentEnum.optional(),
  rank: z.number().optional(),
})

export type VendorUpdateProductAttributeType = z.infer<
  typeof VendorUpdateProductAttribute
>
export const VendorUpdateProductAttribute = z.object({
  name: z.string().optional(),
  ui_component: AttributeUIComponentEnum.optional(),
  values: z.array(z.string()).optional(),
  use_for_variations: z.boolean().optional(),
  rank: z.number().optional(),
})

/* Batch Variant Images */

export type VendorBatchVariantImagesType = z.infer<
  typeof VendorBatchVariantImages
>
export const VendorBatchVariantImages = z.object({
  add: z.array(z.string()).optional(),
  remove: z.array(z.string()).optional(),
})

export type VendorSetVariantAvailabilityType = z.infer<
  typeof VendorSetVariantAvailability
>
export const VendorSetVariantAvailability = z
  .object({
    is_available: z.boolean(),
    // When set with is_available: false, the variant becomes available again
    // automatically once this moment passes.
    unavailable_until: z.coerce.date().nullish(),
    // Only at these branches; left out: every branch (store-wide).
    location_ids: z.array(z.string().min(1)).min(1).max(100).optional(),
  })
  .strict()

export type VendorSetProductAvailabilityType = z.infer<typeof VendorSetProductAvailability>
export const VendorSetProductAvailability = z
  .object({
    is_available: z.boolean(),
    unavailable_until: z.coerce.date().nullish(),
    // Only these variants; left out: every variant of the product.
    variant_ids: z.array(z.string()).min(1).max(200).optional(),
    // Only at these branches; left out: every branch (store-wide).
    location_ids: z.array(z.string().min(1)).min(1).max(100).optional(),
  })
  .strict()

/** Store overrides of a product's sale rules. Left out: unchanged; null: use the synced value. */
export type VendorSetProductSaleRulesType = z.infer<typeof VendorSetProductSaleRules>
export const VendorSetProductSaleRules = z
  .object({
    min_order_qty: z.number().int().min(1).max(10000).nullable().optional(),
    max_order_qty: z.number().int().min(1).max(10000).nullable().optional(),
    is_returnable: z.boolean().nullable().optional(),
    return_days: z.number().int().min(0).max(365).nullable().optional(),
    is_cancellable: z.boolean().nullable().optional(),
  })
  .strict()
