import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"

import {
  ReleaseDeliverySlotBookingStepInput,
  releaseDeliverySlotBookingStep,
} from "../steps/release-delivery-slot-booking"

export type ReleaseDeliverySlotBookingWorkflowInput =
  ReleaseDeliverySlotBookingStepInput

/** Releases a booked slot on order cancellation so its capacity is freed. */
export const releaseDeliverySlotBookingWorkflow = createWorkflow(
  "release-delivery-slot-booking",
  (input: WorkflowData<ReleaseDeliverySlotBookingWorkflowInput>) => {
    const booking = releaseDeliverySlotBookingStep(input)
    return new WorkflowResponse(booking)
  }
)
