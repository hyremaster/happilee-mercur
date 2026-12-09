import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { HttpTypes } from "@mercurjs/types"

import { resolveIntegrationService } from "../../helpers"
import { VendorSetIntegrationCategoryRuleType } from "../../validators"

// POST /vendor/integrations/:provider_id/category-rules — map a provider value
// to one of the store's categories, replacing any rule for that value. The next
// products run applies it.
export const POST = async (
  req: AuthenticatedMedusaRequest<VendorSetIntegrationCategoryRuleType>,
  res: MedusaResponse<HttpTypes.VendorIntegrationCategoryRuleResponse>
) => {
  const scope = { seller_id: req.seller_context!.seller_id, provider_id: req.params.provider_id }
  const { source_field, source_value, category_id } = req.validatedBody
  const service = resolveIntegrationService(req.scope)

  if (!service.getCategoryRuleFields(scope.provider_id).some((field) => field.key === source_field)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Unknown field "${source_field}".`)
  }

  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_category_seller",
    fields: ["product_category_id"],
    filters: { seller_id: scope.seller_id, product_category_id: category_id },
  })
  if (!data.length) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Category ${category_id} was not found.`)
  }

  const [existing] = await service.listIntegrationCategoryRules({ ...scope, source_field, source_value })
  const rule = existing
    ? await service.updateIntegrationCategoryRules({ id: existing.id, category_id })
    : await service.createIntegrationCategoryRules({ ...scope, source_field, source_value, category_id })

  res.json({ rule })
}
