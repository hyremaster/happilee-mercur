import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { syncSearchIndexWorkflow } from "../../../../workflows/search"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const { result } = await syncSearchIndexWorkflow(req.scope).run({
    input: { seller_id: sellerId },
  })
  res.json(result)
}
