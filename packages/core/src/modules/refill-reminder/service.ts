import { MedusaService } from "@medusajs/framework/utils"

import {
  CustomerReminderPreference,
  RefillDispatch,
  RefillItem,
  RefillReminderConfig,
  RefillSchedule,
} from "./models"

class RefillReminderModuleService extends MedusaService({
  RefillReminderConfig,
  RefillItem,
  RefillSchedule,
  RefillDispatch,
  CustomerReminderPreference,
}) {}

export default RefillReminderModuleService
