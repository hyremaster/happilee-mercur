import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import SearchModuleService from "./service"

export const SEARCH_MODULE = MercurModules.SEARCH
export { SearchModuleService }
export * from "./utils/typesense-client"
export * from "./utils/schemas"

export default Module(SEARCH_MODULE, {
  service: SearchModuleService,
})
export * from "./utils/text"
export * from "./utils/trending"
