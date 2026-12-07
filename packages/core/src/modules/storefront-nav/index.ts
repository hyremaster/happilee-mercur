import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import StorefrontNavModuleService from "./service"

export const STOREFRONT_NAV_MODULE = MercurModules.STOREFRONT_NAV
export { StorefrontNavModuleService }

export default Module(STOREFRONT_NAV_MODULE, {
  service: StorefrontNavModuleService,
})
