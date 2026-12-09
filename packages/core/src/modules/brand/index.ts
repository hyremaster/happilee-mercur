import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import BrandModuleService from "./service"

export const BRAND_MODULE = MercurModules.BRAND
export { BrandModuleService }
export * from "./utils/slug"

export default Module(BRAND_MODULE, {
  service: BrandModuleService,
})
