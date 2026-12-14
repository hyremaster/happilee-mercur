import { model } from "@medusajs/framework/utils"
import { UpiCheckoutStatus } from "@mercurjs/types"

/**
 * One row per cart in the S2S UPI intent flow. While it is `active` (or a
 * payment is being processed) the cart is frozen, so the amount the shopper
 * pays is the amount the order is placed for.
 */
const UpiCheckout = model
  .define("UpiCheckout", {
    id: model.id({ prefix: "upichk" }).primaryKey(),
    cart_id: model.text(),
    customer_id: model.text(),
    seller_id: model.text(),
    payment_session_id: model.text(),
    razorpay_order_id: model.text(),
    // Public key of the Razorpay account the order was created on.
    key_id: model.text(),
    // Paise, equal to the Razorpay order amount.
    amount: model.number(),
    currency_code: model.text(),
    email: model.text(),
    contact: model.text(),
    status: model.enum(UpiCheckoutStatus).default(UpiCheckoutStatus.ACTIVE),
    captured_payment_id: model.text().nullable(),
    order_group_id: model.text().nullable(),
    completion_attempts: model.number().default(0),
    last_error: model.text().nullable(),
    last_intent_at: model.dateTime(),
    // Lets the reconciler take the least recently checked rows first.
    last_reconciled_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_upi_checkout_cart_id_unique",
      on: ["cart_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_upi_checkout_razorpay_order_id",
      on: ["razorpay_order_id"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_upi_checkout_status",
      on: ["status", "last_reconciled_at"],
      where: "deleted_at IS NULL",
    },
  ])

export default UpiCheckout
