import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import UpiPaymentModuleService from "./service"

export const UPI_PAYMENT_MODULE = MercurModules.UPI_PAYMENT
export { UpiPaymentModuleService }

export default Module(UPI_PAYMENT_MODULE, {
  service: UpiPaymentModuleService,
})
