import { MedusaResponse } from "@medusajs/framework/http"

import { UpiError } from "../../../workflows/upi-payment/errors"

/** Expected UPI failures keep their status and code; the rest bubble up. */
export async function sendUpiResult<T>(
  res: MedusaResponse,
  run: () => Promise<T>
): Promise<void> {
  try {
    res.status(200).json(await run())
  } catch (error) {
    if (!(error instanceof UpiError)) {
      throw error
    }
    res.status(error.status).json({
      type: "not_allowed",
      code: error.code,
      message: error.message,
    })
  }
}
