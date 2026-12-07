import { z } from "zod"

/** POST /store/carts/:id/delivery-slot */
export type StoreHoldDeliverySlotType = z.infer<typeof StoreHoldDeliverySlot>
export const StoreHoldDeliverySlot = z
  .object({
    key: z.string().trim().min(1, "Delivery slot key is required."),
  })
  .strict()
