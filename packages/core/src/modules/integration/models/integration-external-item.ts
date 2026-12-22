import { model } from "@medusajs/framework/utils"

/**
 * Staged copy of an item (product master row) from an integration provider.
 * Written by the `items` sync stream with bulk SQL upserts (see
 * IntegrationModuleService.upsertExternalItemsPage); projected into Medusa
 * products later. `projection_pending` marks rows whose data changed since the
 * last projection. Provider status codes are stored as-is, not interpreted.
 */
const IntegrationExternalItem = model
  .define("IntegrationExternalItem", {
    id: model.id({ prefix: "intitem" }).primaryKey(),
    seller_id: model.text(),
    provider_id: model.text(),
    external_id: model.text(),
    name: model.text(),
    sku: model.text().nullable(),
    barcode: model.text().nullable(),
    status: model.text().nullable(),
    is_active: model.boolean().default(true),
    manufacturer: model.text().nullable(),
    tax_rate: model.float().nullable(),
    hsn_code: model.text().nullable(),
    attributes: model.json().nullable(),
    raw: model.json().nullable(),
    raw_hash: model.text(),
    projection_pending: model.boolean().default(true),
    /** Fail-closed: false until the rule allows the item. */
    is_eligible: model.boolean().default(false),
    /** Why the item is blocked. Null with is_eligible=false means not evaluated yet. */
    eligibility_reason: model.text().nullable(),
    /** The Medusa product and variant this item became. */
    product_id: model.text().nullable(),
    variant_id: model.text().nullable(),
    /** Why the last product sync failed; for operators, never sent to the panel. */
    projection_error: model.text().nullable(),
    /** The MRP and selling price last written to Medusa; null when it has none. */
    synced_prices: model.json().nullable(),
    /** Why the item gets no price (bad provider data); for operators and counts. */
    price_hold_reason: model.text().nullable(),
    /** Provider attributes last applied to the product. */
    synced_attributes: model.json().nullable(),
    /** Categories the rules last set; a different set means the vendor edited them. */
    synced_category_ids: model.json().nullable(),
    last_seen_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_integration_external_item_unique",
      on: ["seller_id", "provider_id", "external_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_integration_external_item_sku",
      on: ["seller_id", "provider_id", "sku"],
      where: "deleted_at IS NULL AND sku IS NOT NULL",
    },
    {
      // Prices look items up by variant on every product list and page.
      name: "IDX_integration_external_item_variant",
      on: ["variant_id"],
      where: "deleted_at IS NULL AND variant_id IS NOT NULL",
    },
    {
      name: "IDX_integration_external_item_pending",
      on: ["seller_id", "provider_id"],
      where: "deleted_at IS NULL AND projection_pending = true",
    },
  ])

export default IntegrationExternalItem
