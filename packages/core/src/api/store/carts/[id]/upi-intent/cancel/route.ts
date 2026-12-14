import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { cancelUpiIntent } from "../../../../../../workflows/upi-payment/checkout"
import { sendUpiResult } from "../../../upi-errors"

/** POST /store/carts/:id/upi-intent/cancel — release the frozen cart. */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  await sendUpiResult(res, () =>
    cancelUpiIntent(req.scope, req.params.id, req.auth_context.actor_id)
  )
}
