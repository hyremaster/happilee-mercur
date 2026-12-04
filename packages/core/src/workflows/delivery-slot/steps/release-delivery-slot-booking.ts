import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  DeliverySlotBookingStatus,
  MercurModules,
  SlotBookingDTO,
} from "@mercurjs/types"

import { DeliverySlotModuleService } from "../../../modules/delivery-slot"

export type ReleaseDeliverySlotBookingStepInput = {
  order_id: string
}

/**
 * Releases an order's booked slot (`status: booked -> released`), returning
 * capacity to the slot immediately. Idempotent when already released or absent.
 */
export const releaseDeliverySlotBookingStep = createStep(
  "release-delivery-slot-booking",
  async (input: ReleaseDeliverySlotBookingStepInput, { container }) => {
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const booking = await service.getBookingByOrderId(input.order_id)
    if (!booking || booking.status === DeliverySlotBookingStatus.RELEASED) {
      return new StepResponse<SlotBookingDTO | null, { id: string } | null>(
        (booking as unknown as SlotBookingDTO) ?? null,
        null
      )
    }

    const updated = await service.updateSlotBookings({
      id: booking.id,
      status: DeliverySlotBookingStatus.RELEASED,
    })

    return new StepResponse<SlotBookingDTO | null, { id: string } | null>(
      updated as unknown as SlotBookingDTO,
      { id: booking.id }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    await service.updateSlotBookings({
      id: compensation.id,
      status: DeliverySlotBookingStatus.BOOKED,
    })
  }
)
