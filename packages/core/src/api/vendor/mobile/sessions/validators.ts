import { z } from "zod"

export type VendorCreateMobileSessionType = z.infer<typeof VendorCreateMobileSession>
export const VendorCreateMobileSession = z.object({
  device_name: z.string().max(100).optional(),
  platform: z.enum(["ios", "android", "web", "other"]).optional(),
  app_version: z.string().max(40).optional(),
})

export type VendorRefreshMobileSessionType = z.infer<typeof VendorRefreshMobileSession>
export const VendorRefreshMobileSession = z.object({
  refresh_token: z.string().min(10).max(200),
})

export type VendorSetPushTokenType = z.infer<typeof VendorSetPushToken>
export const VendorSetPushToken = z.object({
  token: z.string().min(20).max(4096),
  provider: z.literal("fcm").optional(),
})
