/**
 * The parts of the flow that run other Medusa workflows and the cart
 * completion checks, kept in one place so unit tests can replace them.
 */
import { capturePaymentWorkflow } from "@medusajs/core-flows"
import { IPaymentModuleService, MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { assertCartReadyForOrder } from "../../api/store/carts/assert-cart-ready-for-order"
import { completeCartWithSplitOrdersWorkflow } from "../cart/workflows/complete-cart-with-split-orders"
import { refreshActiveSlotHold } from "../delivery-slot/utils/refresh-slot-hold"

export { assertCartReadyForOrder, refreshActiveSlotHold }

/** Returns the error message when the cart could not be turned into orders. */
export async function runSplitCompletion(
  container: MedusaContainer,
  cartId: string
): Promise<string | null> {
  const { errors } = await completeCartWithSplitOrdersWorkflow(container).run({
    input: { cart_id: cartId },
    throwOnError: false,
  })
  return errors?.[0]
    ? (errors[0].error?.message ?? "Cart completion failed")
    : null
}

/** For an order left without its payment record by an interrupted completion. */
export async function recordMissingPayment(
  container: MedusaContainer,
  paymentSessionId: string
): Promise<void> {
  const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)
  const payment = await paymentModule.authorizePaymentSession(
    paymentSessionId,
    {}
  )
  await capturePaymentWorkflow(container).run({
    input: { payment_id: payment.id },
  })
}
