import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { getUpiIntentStatus } from "../../../../../../workflows/upi-payment/checkout"
import { sendUpiResult } from "../../../upi-errors"

/** GET /store/carts/:id/upi-intent/status — read-only, for polling. */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  await sendUpiResult(res, () =>
    getUpiIntentStatus(req.scope, req.params.id, req.auth_context.actor_id)
  )
}
