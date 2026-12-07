import { model } from "@medusajs/framework/utils"

/**
 * One line of a staged POS bill. Replaced as a set whenever its bill's data
 * changes. Quantities are in the units the POS billed (loose tablets for
 * strip medicines on GoFrugal), never converted here.
 */
const IntegrationExternalSaleLine = model
  .define("IntegrationExternalSaleLine", {
    id: model.id({ prefix: "intsalel" }).primaryKey(),
    /** `integration_external_sale.id`. */
    sale_id: model.text(),
    seller_id: model.text(),
    provider_id: model.text(),
    line_no: model.number(),
    item_external_id: model.text(),
    item_name: model.text().nullable(),
    quantity: model.float(),
    unit_price: model.bigNumber().nullable(),
    mrp: model.bigNumber().nullable(),
    amount: model.bigNumber().nullable(),
    attributes: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_integration_external_sale_line_sale_id",
      on: ["sale_id"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_integration_external_sale_line_item",
      on: ["seller_id", "provider_id", "item_external_id"],
      where: "deleted_at IS NULL",
    },
  ])

export default IntegrationExternalSaleLine
