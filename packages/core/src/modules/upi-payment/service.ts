import { MedusaService } from "@medusajs/framework/utils"

import { UpiCheckout, UpiPaymentAttempt } from "./models"

class UpiPaymentModuleService extends MedusaService({
  UpiCheckout,
  UpiPaymentAttempt,
}) {}

export default UpiPaymentModuleService
