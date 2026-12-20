import { MedusaService } from "@medusajs/framework/utils"

import MemberDeviceSession from "./models/member-device-session"

class MemberSessionModuleService extends MedusaService({
  MemberDeviceSession,
}) {}

export default MemberSessionModuleService
