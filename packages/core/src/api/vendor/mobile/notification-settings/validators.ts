import { z } from "zod"

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)")

export type VendorUpdateNotificationSettingsType = z.infer<typeof VendorUpdateNotificationSettings>
export const VendorUpdateNotificationSettings = z
  .object({
    new_orders: z.boolean().optional(),
    order_updates: z.boolean().optional(),
    quiet_hours_start: time.nullable().optional(),
    quiet_hours_end: time.nullable().optional(),
    timezone: z
      .string()
      .max(64)
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone })
          return true
        } catch {
          return false
        }
      }, "Unknown timezone")
      .optional(),
  })
  .refine(
    (body) =>
      (body.quiet_hours_start === undefined) === (body.quiet_hours_end === undefined) &&
      (body.quiet_hours_start === null) === (body.quiet_hours_end === null),
    { message: "Send both quiet hours times together, or clear both.", path: ["quiet_hours_end"] }
  )
