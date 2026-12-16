import { MedusaService } from "@medusajs/framework/utils"

import { ManagedPriceList } from "./models"

export default class StorePricingModuleService extends MedusaService({
  ManagedPriceList,
}) {}
