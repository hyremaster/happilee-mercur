import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { resolveIntegrationService } from "../../../helpers"

// DELETE /vendor/integrations/:provider_id/category-rules/:rule_id
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const service = resolveIntegrationService(req.scope)
  const [rule] = await service.listIntegrationCategoryRules({
    id: req.params.rule_id,
    seller_id: req.seller_context!.seller_id,
    provider_id: req.params.provider_id,
  })
  if (!rule) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Rule ${req.params.rule_id} was not found.`)
  }
  await service.softDeleteIntegrationCategoryRules([rule.id])
  res.json({ id: rule.id, object: "integration_category_rule", deleted: true })
}
