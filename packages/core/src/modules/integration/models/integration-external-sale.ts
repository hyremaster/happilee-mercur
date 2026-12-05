import { model } from "@medusajs/framework/utils"

/**
 * A walk-in / POS bill staged from an integration provider (D-051). Written
 * by the sales streams with bulk SQL upserts (see utils/sales-staging.ts).
 * Never a Medusa order: POS bills must not touch order numbering, commissions
 * or inventory reservations.
 *
 * Personal data is kept to what reminders need: the phone only as normalised
 * E.164 (`phone_e164`, null unless `phone_status` is `valid`), the customer
 * name only when the phone is valid, and never the raw text typed at the
 * counter. No cost prices, no raw provider payload.
 */
const IntegrationExternalSale = model
  .define("IntegrationExternalSale", {
    id: model.id({ prefix: "intsale" }).primaryKey(),
    seller_id: model.text(),
    provider_id: model.text(),
    /** Stable bill key built by the provider. */
    external_id: model.text(),
    location_external_id: model.text(),
    /** Printed invoice number; may change when the POS corrects a series. */
    document_number: model.text().nullable(),
    /** `sale`, `return` or `cancelled` (ExternalSaleKind). */
    kind: model.text(),
    /** Bill date in the store's local time, `YYYY-MM-DD`. */
    bill_date: model.text(),
    billed_at: model.dateTime().nullable(),
    customer_code: model.text().nullable(),
    customer_name: model.text().nullable(),
    phone_e164: model.text().nullable(),
    /** `valid`, `invalid` or `blank` (PhoneStatus). */
    phone_status: model.text(),
    total_amount: model.bigNumber().nullable(),
    discount_amount: model.bigNumber().nullable(),
    line_count: model.number().default(0),
    attributes: model.json().nullable(),
    /** The provider's change marker for this bill. */
    external_cursor: model.text().nullable(),
    raw_hash: model.text(),
    last_seen_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_integration_external_sale_unique",
      on: ["seller_id", "provider_id", "external_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_integration_external_sale_phone",
      on: ["seller_id", "provider_id", "phone_e164", "bill_date"],
      where: "deleted_at IS NULL AND phone_e164 IS NOT NULL",
    },
    {
      name: "IDX_integration_external_sale_bill_date",
      on: ["seller_id", "provider_id", "bill_date"],
      where: "deleted_at IS NULL",
    },
  ])

export default IntegrationExternalSale
