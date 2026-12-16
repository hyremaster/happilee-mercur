import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import StorePricingModuleService from "./service"

export const STORE_PRICING_MODULE = MercurModules.STORE_PRICING
export { StorePricingModuleService }

export default Module(STORE_PRICING_MODULE, {
  service: StorePricingModuleService,
})
