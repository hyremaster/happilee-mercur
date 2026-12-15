import { model } from "@medusajs/framework/utils"

/**
 * Customer back-in-stock ("Notify me") subscription (KX-P11-04 / FR-CAT-008, FR-NOT-006).
 *
 * Scoped to a seller + product (optional variant + optional branch stock_location_id).
 * When branch stock transitions 0 -> >0, active rows matching that variant & branch
 * receive a WhatsApp restock alert via Happilee and transition to `notified`.
 */
const StockSubscription = model
  .define("StockSubscription", {
    id: model.id({ prefix: "stksub" }).primaryKey(),
    seller_id: model.text(),
    customer_id: model.text().nullable(),
    phone: model.text(),
    product_id: model.text(),
    variant_id: model.text().nullable(),
    stock_location_id: model.text().nullable(),
    status: model.text().default("active"),
    notified_at: model.dateTime().nullable(),
    provider_message_id: model.text().nullable(),
    last_error: model.text().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_stock_subscription_restock_lookup",
      on: ["seller_id", "status", "product_id", "stock_location_id"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_stock_subscription_customer",
      on: ["seller_id", "customer_id", "status"],
      where: "deleted_at IS NULL",
    },
  ])

export default StockSubscription
