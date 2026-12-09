import { z } from "zod"

const coordinate = z.number().finite()

/** POST /store/sellers/:id/serviceability/notify */
export type StoreServiceabilityNotifyType = z.infer<typeof StoreServiceabilityNotify>
export const StoreServiceabilityNotify = z
  .object({
    postal_code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9 -]{2,11}$/, "Enter a valid pincode."),
    latitude: coordinate.min(-90).max(90).optional(),
    longitude: coordinate.min(-180).max(180).optional(),
  })
  .strict()
  .refine((b) => (b.latitude === undefined) === (b.longitude === undefined), {
    message: "Send latitude and longitude together.",
  })
