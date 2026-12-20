import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import MemberSessionModuleService from "../../../../modules/member-session/service"
import { upsertMemberNotificationSettingWorkflow } from "../../../../workflows/member-session"
import { VendorUpdateNotificationSettingsType } from "./validators"

type NotificationSettings = {
  new_orders: boolean
  order_updates: boolean
  quiet_hours_start: string | null
  quiet_hours_end: string | null
  timezone: string
}

/** Stored choices, or the defaults: everything on, no quiet hours, IST. */
const view = (row: Partial<NotificationSettings> | undefined): NotificationSettings => ({
  new_orders: row?.new_orders ?? true,
  order_updates: row?.order_updates ?? true,
  quiet_hours_start: row?.quiet_hours_start ?? null,
  quiet_hours_end: row?.quiet_hours_end ?? null,
  timezone: row?.timezone ?? "Asia/Kolkata",
})

/** GET /vendor/mobile/notification-settings: my push choices for the selected store. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const service = req.scope.resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)
  const [row] = await service.listMemberNotificationSettings({
    member_id: req.auth_context.actor_id,
    seller_id: req.seller_context!.seller_id,
  })
  res.json({ notification_settings: view(row) })
}

/** POST /vendor/mobile/notification-settings: change them (only the fields sent). */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpdateNotificationSettingsType>,
  res: MedusaResponse
) => {
  const { result } = await upsertMemberNotificationSettingWorkflow(req.scope).run({
    input: {
      member_id: req.auth_context.actor_id,
      seller_id: req.seller_context!.seller_id,
      ...req.validatedBody,
    },
  })
  res.json({ notification_settings: view(result) })
}
