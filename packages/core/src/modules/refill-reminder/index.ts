import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import RefillReminderModuleService from "./service"

export const REFILL_REMINDER_MODULE = MercurModules.REFILL_REMINDER
export { RefillReminderModuleService }

export default Module(REFILL_REMINDER_MODULE, {
  service: RefillReminderModuleService,
})
export * from "./utils"
