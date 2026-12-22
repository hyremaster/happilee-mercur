import { SubscriberConfig } from "@medusajs/framework"
import { PricingEvents, ProductEvents } from "@medusajs/framework/utils"
import { SearchEvents } from "@mercurjs/types"

import { clearProductListCache } from "../workflows/storefront-nav/utils/product-list-cache"

/** Products, prices or a variant's on/off switch changed: the store product list must show it at once. */
export default async function clearProductListCacheHandler() {
  clearProductListCache()
}

export const config: SubscriberConfig = {
  event: [
    "product.created",
    "product.updated",
    "product.deleted",
    ProductEvents.PRODUCT_CREATED,
    ProductEvents.PRODUCT_UPDATED,
    ProductEvents.PRODUCT_DELETED,
    ProductEvents.PRODUCT_VARIANT_CREATED,
    ProductEvents.PRODUCT_VARIANT_UPDATED,
    ProductEvents.PRODUCT_VARIANT_DELETED,
    ProductEvents.PRODUCT_CATEGORY_CREATED,
    ProductEvents.PRODUCT_CATEGORY_UPDATED,
    ProductEvents.PRODUCT_CATEGORY_DELETED,
    PricingEvents.PRICE_CREATED,
    PricingEvents.PRICE_UPDATED,
    PricingEvents.PRICE_DELETED,
    PricingEvents.PRICE_LIST_CREATED,
    PricingEvents.PRICE_LIST_UPDATED,
    PricingEvents.PRICE_LIST_DELETED,
    SearchEvents.PRODUCTS_CHANGED,
    SearchEvents.PRODUCTS_DELETED,
    SearchEvents.BRANCH_STOCK_CHANGED,
    SearchEvents.ENTITIES_CHANGED,
  ],
  context: {
    subscriberId: "clear-product-list-cache-handler",
  },
}
