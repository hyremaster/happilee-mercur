import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { DeliverySlotModuleService } from "../../../../../../../modules/delivery-slot"
import {
  deleteSlotTemplateWorkflow,
  upsertSlotTemplateWorkflow,
} from "../../../../../../../workflows/delivery-slot"
import { validateSellerStockLocation } from "../../../../../stock-locations/helpers"
import { VendorBatchSlotTemplatesType } from "../../../../validators"

/**
 * POST /vendor/delivery-slots/locations/:location_id/templates/batch
 *
 * Saves a branch's weekly slot grid in one request: each `upsert` entry is
 * matched by weekday + start time, each `delete` id must be one of this
 * branch's templates. Returns the branch's templates afterwards.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorBatchSlotTemplatesType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const locationId = req.params.location_id
  await validateSellerStockLocation(req.scope, sellerId, locationId)

  const service = req.scope.resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)
  const { upsert, delete: deleteIds } = req.validatedBody

  if (deleteIds.length) {
    const own = await service.listSlotTemplates(
      { id: deleteIds, stock_location_id: locationId },
      { select: ["id"], take: null }
    )
    if (own.length !== new Set(deleteIds).size) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Some of these slots don't belong to this branch."
      )
    }
  }

  for (const id of deleteIds) {
    await deleteSlotTemplateWorkflow(req.scope).run({
      input: { id, stock_location_id: locationId },
    })
  }
  for (const template of upsert) {
    await upsertSlotTemplateWorkflow(req.scope).run({
      input: { stock_location_id: locationId, ...template },
    })
  }

  const templates = await service.listSlotTemplates(
    { stock_location_id: locationId },
    { order: { weekday: "ASC", start_time: "ASC" }, take: null }
  )
  res.status(200).json({ templates })
}
