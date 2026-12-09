import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import { DeliverySlotModuleService } from "../../../../modules/delivery-slot"
import { upsertDeliveryChargeRuleWorkflow } from "../../../../workflows/delivery-slot"
import { VendorUpsertDeliveryChargeRuleType } from "../validators"

/** GET /vendor/delivery-slots/charge-rules */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const slotService = req.scope.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const rule = await slotService.getDeliveryChargeRuleBySellerId(sellerId)
  res.json({ rule })
}

/** POST /vendor/delivery-slots/charge-rules */
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorUpsertDeliveryChargeRuleType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const { result: rule } = await upsertDeliveryChargeRuleWorkflow(req.scope).run({
    input: {
      seller_id: sellerId,
      ...req.validatedBody,
    },
  })
  res.status(200).json({ rule })
}
