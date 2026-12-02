import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { HttpTypes } from "@mercurjs/types"

import { resolveIntegrationService } from "../../../helpers"
import { VendorListIntegrationCategoryRuleValuesType } from "../../../validators"

// GET /vendor/integrations/:provider_id/category-rules/values?field= — the
// values of a field among eligible items, each with its rule if it has one.
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorListIntegrationCategoryRuleValuesType>,
  res: MedusaResponse<HttpTypes.VendorIntegrationCategoryRuleValuesResponse>
) => {
  const scope = { seller_id: req.seller_context!.seller_id, provider_id: req.params.provider_id }
  const service = resolveIntegrationService(req.scope)
  const fields = service.getCategoryRuleFields(scope.provider_id)
  const field = req.validatedQuery.field as string | undefined ?? fields[0]?.key

  if (field && !fields.some((candidate) => candidate.key === field)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Unknown field "${field}".`)
  }
  if (!field) {
    res.json({ fields, values: [] })
    return
  }

  const [values, rules] = await Promise.all([
    service.listCategoryRuleValues(scope, field),
    service.listIntegrationCategoryRules({ ...scope, source_field: field }, { take: null }),
  ])
  const ruleByValue = new Map(rules.map((rule) => [rule.source_value, rule]))

  res.json({
    fields,
    values: values.map((value) => ({
      ...value,
      rule_id: ruleByValue.get(value.value)?.id ?? null,
      category_id: ruleByValue.get(value.value)?.category_id ?? null,
    })),
  })
}
