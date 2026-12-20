import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import MemberSessionModuleService from "./service"

export const MEMBER_SESSION_MODULE = MercurModules.MEMBER_SESSION
export { MemberSessionModuleService }
export * from "./utils/tokens"
export * from "./push"

export default Module(MEMBER_SESSION_MODULE, {
  service: MemberSessionModuleService,
})
