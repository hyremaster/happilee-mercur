import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { getUpiService, listAttempts } from "../../../workflows/upi-payment/store"
import { AdminGetUpiCheckouts } from "./validators"

/** GET /admin/upi-checkouts?status=amount_mismatch,completion_failed */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const parsed = AdminGetUpiCheckouts.safeParse(req.query)
  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      parsed.error.issues.map((i) => i.message).join(", ")
    )
  }
  const { status, limit, offset } = parsed.data
  const statuses = status?.split(",").filter(Boolean)

  const [rows, count] = await getUpiService(req.scope).listAndCountUpiCheckouts(
    statuses?.length ? { status: statuses as never } : {},
    { take: limit, skip: offset, order: { updated_at: "DESC" } }
  )
  const upi_checkouts = await Promise.all(
    rows.map(async (row) => ({
      ...row,
      attempts: await listAttempts(req.scope, row.id),
    }))
  )
  res.json({ upi_checkouts, count, limit, offset })
}
