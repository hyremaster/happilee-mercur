import { model } from "@medusajs/framework/utils"

/**
 * Maps one provider value (a category code or manufacturer) to one of the
 * store's product categories. Applied by the products stream.
 */
const IntegrationCategoryRule = model
  .define("integration_category_rule", {
    id: model.id({ prefix: "icatrule" }).primaryKey(),
    seller_id: model.text(),
    provider_id: model.text(),
    source_field: model.text(),
    source_value: model.text(),
    category_id: model.text(),
  })
  .indexes([
    {
      name: "IDX_integration_category_rule_unique",
      on: ["seller_id", "provider_id", "source_field", "source_value"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default IntegrationCategoryRule
