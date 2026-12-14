import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { setStoreUpiIntent } from "../../../../../workflows/upi-payment/enable"
import { sendUpiResult } from "../../../../store/carts/upi-errors"
import { AdminSetStoreUpiIntentType } from "../../../upi-checkouts/validators"

/**
 * POST /admin/sellers/:id/upi-intent — turn UPI intent on or off for a store,
 * once Razorpay has enabled S2S UPI on its merchant account.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<AdminSetStoreUpiIntentType>,
  res: MedusaResponse
) => {
  await sendUpiResult(res, () =>
    setStoreUpiIntent(req.scope, req.params.id, req.validatedBody)
  )
}
