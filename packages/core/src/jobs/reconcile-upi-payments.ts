import { MedusaContainer } from "@medusajs/framework/types"

import { reconcileUpiPayments } from "../workflows/upi-payment/reconcile"

/**
 * Completes UPI intent payments whose webhook was late or lost, and expires
 * idle checkouts. Safe to run on several instances: each cart is locked.
 */
export default async function reconcileUpiPaymentsJob(
  container: MedusaContainer
) {
  await reconcileUpiPayments(container)
}

export const config = {
  name: "reconcile-upi-payments",
  schedule: "*/2 * * * *",
}
