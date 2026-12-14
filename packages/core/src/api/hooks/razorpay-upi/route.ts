import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { handleUpiWebhook } from "../../../workflows/upi-payment/webhook"

/**
 * Razorpay webhook for S2S UPI intent only (`payment.captured`,
 * `payment.failed`). Separate from /hooks/payment/razorpay_razorpay, which
 * serves Standard Checkout and never completes a cart.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { status, outcome } = await handleUpiWebhook(req.scope, {
    rawBody: req.rawBody as Buffer | undefined,
    signature: req.get("x-razorpay-signature"),
    body: req.body,
  })
  res.status(status).json({ outcome })
}
