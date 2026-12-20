import { MedusaService } from "@medusajs/framework/utils"

import MemberDeviceSession from "./models/member-device-session"
import MemberNotificationSetting from "./models/member-notification-setting"

class MemberSessionModuleService extends MedusaService({
  MemberDeviceSession,
  MemberNotificationSetting,
}) {}

export default MemberSessionModuleService
