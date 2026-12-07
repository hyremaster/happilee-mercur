import { MedusaService } from "@medusajs/framework/utils"

import { RefillItem, RefillReminderConfig } from "./models"

class RefillReminderModuleService extends MedusaService({
  RefillReminderConfig,
  RefillItem,
}) {}

export default RefillReminderModuleService
