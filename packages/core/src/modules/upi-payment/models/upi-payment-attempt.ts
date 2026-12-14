import { model } from "@medusajs/framework/utils"
import { UpiAttemptStatus } from "@mercurjs/types"

/** One row per Razorpay `create/upi` call. */
const UpiPaymentAttempt = model
  .define("UpiPaymentAttempt", {
    id: model.id({ prefix: "upiatt" }).primaryKey(),
    checkout_id: model.text(),
    // Kept here so the per-customer rate limit needs no join.
    customer_id: model.text(),
    // Null until Razorpay answers.
    razorpay_payment_id: model.text().nullable(),
    provider: model.text().nullable(),
    intent_url: model.text().nullable(),
    status: model.enum(UpiAttemptStatus).default(UpiAttemptStatus.INITIATED),
    error_code: model.text().nullable(),
    error_description: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_upi_payment_attempt_payment_id_unique",
      on: ["razorpay_payment_id"],
      unique: true,
      where: "razorpay_payment_id IS NOT NULL AND deleted_at IS NULL",
    },
    {
      name: "IDX_upi_payment_attempt_checkout_id",
      on: ["checkout_id"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_upi_payment_attempt_customer_created",
      on: ["customer_id", "created_at"],
      where: "deleted_at IS NULL",
    },
  ])

export default UpiPaymentAttempt
