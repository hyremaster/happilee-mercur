import { UPI_PROVIDERS } from "@mercurjs/types"
import { z } from "zod"

// Email and phone are deliberately not accepted: only the cart's and the
// account's own details are sent to Razorpay.
export const StoreCreateUpiIntent = z.object({
  provider: z.enum(UPI_PROVIDERS).optional(),
})

export type StoreCreateUpiIntentType = z.infer<typeof StoreCreateUpiIntent>
