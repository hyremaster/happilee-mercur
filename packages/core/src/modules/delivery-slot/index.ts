import { Module } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import DeliverySlotModuleService from "./service"

export const DELIVERY_SLOT_MODULE = MercurModules.DELIVERY_SLOT
export { DeliverySlotModuleService }
export type {
  ResolveDaySlotsInput,
  ResolveSingleSlotInput,
  ResolvedDaySlotsResult,
} from "./service"
export * from "./utils"

export default Module(DELIVERY_SLOT_MODULE, {
  service: DeliverySlotModuleService,
})
