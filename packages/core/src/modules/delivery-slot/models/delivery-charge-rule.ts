import { model } from "@medusajs/framework/utils"

/**
 * Per-seller delivery charge rules (P06 §4, FR-DCH-001..003, FR-DEL-008).
 * One active rule row per `seller_id`. Amounts are stored in store major
 * currency units (INR rupees in this setup).
 */
const DeliveryChargeRule = model
  .define("DeliveryChargeRule", {
    id: model.id({ prefix: "dcrul" }).primaryKey(),
    seller_id: model.text(),
    base_amount: model.number().default(0),
    /** `{ items: [{ up_to_km, amount }] }` sorted ascending by `up_to_km`. */
    distance_tiers: model.json().nullable(),
    free_above_subtotal: model.number().nullable(),
    /** `{ express?: number, within_12h?: number }`. */
    slot_type_surcharge: model.json().nullable(),
    is_active: model.boolean().default(true),
  })
  .indexes([
    {
      name: "IDX_delivery_charge_rule_seller_id_unique",
      on: ["seller_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default DeliveryChargeRule
