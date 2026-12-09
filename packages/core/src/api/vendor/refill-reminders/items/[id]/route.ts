import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type RefillReminderModuleService from "../../../../../modules/refill-reminder/service"
import { VendorUpdateRefillItemType } from "../../validators"

const ownItem = async (req: AuthenticatedMedusaRequest) => {
  const service = req.scope.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)
  const [item] = await service.listRefillItems({ id: req.params.id, seller_id: req.seller_context!.seller_id }, { take: 1 })
  if (!item) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Refill item with id: ${req.params.id} was not found`)
  }
  return { service, item }
}

// POST /vendor/refill-reminders/items/:id: turn an item on or off, allow a
// flagged one, set its group or default interval.
export const POST = async (req: AuthenticatedMedusaRequest<VendorUpdateRefillItemType>, res: MedusaResponse) => {
  const { service, item } = await ownItem(req)
  const refill_item = await service.updateRefillItems({ id: item.id, ...req.validatedBody })
  res.json({ refill_item })
}

// DELETE /vendor/refill-reminders/items/:id: take an item off the list.
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const { service, item } = await ownItem(req)
  await service.deleteRefillItems(item.id)
  res.json({ id: item.id, object: "refill_item", deleted: true })
}
