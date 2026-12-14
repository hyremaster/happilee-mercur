import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { retryUpiCheckout } from "../../../../../workflows/upi-payment/reconcile"
import { sendUpiResult } from "../../../../store/carts/upi-errors"

/** POST /admin/upi-checkouts/:cart_id/retry — complete a paid, stuck cart. */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  await sendUpiResult(res, () =>
    retryUpiCheckout(req.scope, req.params.cart_id)
  )
}
