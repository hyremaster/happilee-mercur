import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { syncSearchIndexWorkflow } from "../../../../workflows/search"

export const POST = async (
  req: AuthenticatedMedusaRequest<{ seller_id?: string }>,
  res: MedusaResponse
) => {
  const rawSellerId = (req.body as Record<string, unknown> | undefined)?.seller_id
  const sellerId =
    typeof rawSellerId === "string" && rawSellerId.trim()
      ? rawSellerId.trim()
      : undefined

  const { result } = await syncSearchIndexWorkflow(req.scope).run({
    input: sellerId ? { seller_id: sellerId } : {},
  })
  res.json(result)
}
