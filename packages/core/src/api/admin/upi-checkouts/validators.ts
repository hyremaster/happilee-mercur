import { z } from "zod"

export const AdminGetUpiCheckouts = z.object({
  /** One status, or several separated by commas. */
  status: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type AdminGetUpiCheckoutsType = z.infer<typeof AdminGetUpiCheckouts>

export const AdminSetStoreUpiIntent = z.object({
  enabled: z.boolean(),
  /** Only when the webhook is added by hand in the Razorpay dashboard. */
  webhook_secret: z.string().min(16).optional(),
})

export type AdminSetStoreUpiIntentType = z.infer<typeof AdminSetStoreUpiIntent>
