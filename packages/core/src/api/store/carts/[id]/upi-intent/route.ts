import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { createUpiIntent } from "../../../../../workflows/upi-payment/create-upi-intent"
import { sendUpiResult } from "../../upi-errors"
import { StoreCreateUpiIntentType } from "./validators"

/** POST /store/carts/:id/upi-intent — a `upi://` link for the cart. */
export const POST = async (
  req: AuthenticatedMedusaRequest<StoreCreateUpiIntentType>,
  res: MedusaResponse
) => {
  await sendUpiResult(res, () =>
    createUpiIntent(req.scope, {
      cartId: req.params.id,
      customerId: req.auth_context.actor_id,
      provider: req.validatedBody.provider,
      // req.ip honours only the trusted proxy, unlike a raw header read.
      ip: (req.ip ?? "").replace(/^::ffff:/, ""),
      userAgent: req.get("user-agent") || "unknown",
    })
  )
}
