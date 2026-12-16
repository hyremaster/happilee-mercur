import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { batchInventoryItemLevelsWorkflow } from "@medusajs/core-flows"
import { HttpTypes } from "@mercurjs/types"

import { notifyRestockedInventoryItems } from "../../../../../../workflows/marketplace-profile/utils/notify-back-in-stock"
import { validateSellerInventoryItem } from "../../../helpers"
import { VendorBatchInventoryItemLocationsLevelType } from "../../../validators"

export const POST = async (
  req: AuthenticatedMedusaRequest<VendorBatchInventoryItemLocationsLevelType>,
  res: MedusaResponse<HttpTypes.VendorBatchInventoryItemLevelResponse>
) => {
  const { id } = req.params

  await validateSellerInventoryItem(req.scope,  req.seller_context!.seller_id, id)

  const creates =
    req.validatedBody.create?.map((c) => ({
      ...c,
      inventory_item_id: id,
    })) ?? []
  const updates =
    req.validatedBody.update?.map((u) => ({
      ...u,
      inventory_item_id: id,
    })) ?? []

  const prevByLocation = new Map<string, { stocked: number; reserved: number }>()
  if (updates.length) {
    const existing = await req.scope.resolve(Modules.INVENTORY).listInventoryLevels({
      inventory_item_id: id,
      location_id: updates.map((u) => u.location_id),
    })
    for (const l of existing) {
      prevByLocation.set(l.location_id, {
        stocked: Number(l.stocked_quantity ?? 0),
        reserved: Number(l.reserved_quantity ?? 0),
      })
    }
  }

  const { result } = await batchInventoryItemLevelsWorkflow(req.scope).run({
    input: {
      delete: req.validatedBody.delete ?? [],
      create: creates,
      update: updates,
      force: req.validatedBody.force ?? false,
    },
  })

  const restocked: Array<{
    inventory_item_id: string
    location_id: string
    seller_id: string
  }> = []
  for (const c of creates) {
    if (Number(c.stocked_quantity ?? 0) > 0) {
      restocked.push({
        inventory_item_id: id,
        location_id: c.location_id,
        seller_id: req.seller_context!.seller_id,
      })
    }
  }
  for (const u of updates) {
    if (u.stocked_quantity === undefined) continue
    const prev = prevByLocation.get(u.location_id)
    const prevAvail = (prev?.stocked ?? 0) - (prev?.reserved ?? 0)
    const nextAvail = Number(u.stocked_quantity) - (prev?.reserved ?? 0)
    if (prevAvail <= 0 && nextAvail > 0) {
      restocked.push({
        inventory_item_id: id,
        location_id: u.location_id,
        seller_id: req.seller_context!.seller_id,
      })
    }
  }
  if (restocked.length) {
    await notifyRestockedInventoryItems(req.scope, restocked)
  }

  res.json({
    created: result.created,
    updated: result.updated,
    deleted: result.deleted,
  })
}
