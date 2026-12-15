import { z } from "zod"

/** POST /store/sellers/:id/stock-subscriptions */
export const StoreCreateStockSubscription = z.object({
  product_id: z.string().trim().min(1),
  variant_id: z.string().trim().min(1).nullish(),
  stock_location_id: z.string().trim().min(1).nullish(),
  phone: z.string().trim().min(6).max(24).nullish(),
})

export type StoreCreateStockSubscriptionType = z.infer<
  typeof StoreCreateStockSubscription
>
