import { z } from "zod"

export type VendorCreateRoleType = z.infer<typeof VendorCreateRole>
export const VendorCreateRole = z.object({
  name: z.string().min(1).max(60),
  description: z.string().max(200).nullable().optional(),
  permissions: z.array(z.string()).min(1),
})

export type VendorUpdateRoleType = z.infer<typeof VendorUpdateRole>
export const VendorUpdateRole = z.object({
  name: z.string().min(1).max(60).optional(),
  description: z.string().max(200).nullable().optional(),
  permissions: z.array(z.string()).optional(),
})

export type VendorDeleteRoleParamsType = z.infer<typeof VendorDeleteRoleParams>
export const VendorDeleteRoleParams = z.object({
  reassign_to: z.string().optional(),
})
