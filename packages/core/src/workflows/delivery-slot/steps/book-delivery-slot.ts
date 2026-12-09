import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  DeliverySlotBookingStatus,
  DeliverySlotPromiseType,
  MercurModules,
  SlotBookingDTO,
} from "@mercurjs/types"

import {
  DeliverySlotModuleService,
  computeRemainingCapacity,
  parseSlotKey,
} from "../../../modules/delivery-slot"
import { VirtualSlotInput } from "./hold-delivery-slot"

export type BookDeliverySlotStepInput = {
  order_id: string
  slot_key: string
  cart_id?: string
  timezone?: string
  virtual_slot?: VirtualSlotInput
  now?: Date | string
}

type ConsumedHoldSnapshot = {
  slot_key: string
  stock_location_id: string
  cart_id: string
  starts_at: Date | null
  ends_at: Date | null
  promise_type: DeliverySlotPromiseType
  expires_at: Date
}

type BookCompensation =
  | { action: "noop" }
  | {
      action: "created"
      booking_id: string
      consumed_hold: ConsumedHoldSnapshot | null
    }

const toDate = (value: Date | string, field: string): Date => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid timestamp for "${field}".`
    )
  }
  return date
}

/**
 * Converts a cart's slot hold (or directly claims capacity if no hold exists)
 * into a confirmed `SlotBooking` for `order_id`. Must run inside
 * `acquireLockStep` on `slot:<slot_key>`.
 *
 * Compensation deletes the booking and restores the consumed hold if still
 * unexpired so failed checkout rolls back cleanly (FR-CHK-009).
 */
export const bookDeliverySlotStep = createStep(
  "book-delivery-slot",
  async (input: BookDeliverySlotStepInput, { container }) => {
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const parsed = parseSlotKey(input.slot_key)
    const now = input.now ? toDate(input.now, "now") : new Date()

    const existingBooking = await service.getBookingByOrderId(input.order_id)
    if (existingBooking) {
      if (existingBooking.status === DeliverySlotBookingStatus.BOOKED) {
        return new StepResponse<SlotBookingDTO, BookCompensation>(
          existingBooking as unknown as SlotBookingDTO,
          { action: "noop" }
        )
      }
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "A released slot booking already exists for this order."
      )
    }

    const existingHold = input.cart_id
      ? await service.getHoldByCartId(input.cart_id)
      : null
    const hasActiveHoldForSlot = Boolean(
      existingHold &&
        existingHold.slot_key === input.slot_key &&
        toDate(existingHold.expires_at, "expires_at").getTime() > now.getTime()
    )

    let startsAt: Date
    let endsAt: Date
    let promiseType: DeliverySlotPromiseType

    if (parsed.is_within_12h) {
      if (!input.virtual_slot) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "virtual_slot capacity and window are required for within_12h bookings."
        )
      }
      const usage = await service.getSlotUsage(input.slot_key, {
        now,
        exclude_cart_id: input.cart_id,
      })
      const remaining = computeRemainingCapacity({
        capacity: input.virtual_slot.capacity,
        booked: usage.booked,
        active_holds: usage.active_holds,
      })
      if (remaining <= 0) {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "This delivery slot is full."
        )
      }
      startsAt = toDate(input.virtual_slot.starts_at, "virtual_slot.starts_at")
      endsAt = toDate(input.virtual_slot.ends_at, "virtual_slot.ends_at")
      promiseType = input.virtual_slot.promise_type
    } else {
      const { is_closed, slot } = await service.resolveSingleSlot({
        slot_key: input.slot_key,
        now,
        exclude_cart_id: input.cart_id,
        timezone: input.timezone,
      })
      if (is_closed) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Delivery is closed on this date."
        )
      }
      if (!slot) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          "Delivery slot was not found."
        )
      }
      if (slot.remaining <= 0) {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "This delivery slot is full."
        )
      }
      // If the cart held an active reservation before cut-off, let checkout finish;
      // otherwise enforce cut-off on an expired or unheld booking attempt.
      if (!hasActiveHoldForSlot && slot.reason === "past_cutoff") {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "This delivery slot is past its cut-off time."
        )
      }
      startsAt = slot.starts_at
      endsAt = slot.ends_at
      promiseType = DeliverySlotPromiseType.SLOT
    }

    const booking = await service.createSlotBookings({
      slot_key: input.slot_key,
      order_id: input.order_id,
      stock_location_id: parsed.stock_location_id,
      starts_at: startsAt,
      ends_at: endsAt,
      promise_type: promiseType,
      status: DeliverySlotBookingStatus.BOOKED,
    })

    let consumedHold: ConsumedHoldSnapshot | null = null
    if (existingHold) {
      consumedHold = {
        slot_key: existingHold.slot_key,
        stock_location_id: existingHold.stock_location_id,
        cart_id: existingHold.cart_id,
        starts_at: existingHold.starts_at ? toDate(existingHold.starts_at, "starts_at") : null,
        ends_at: existingHold.ends_at ? toDate(existingHold.ends_at, "ends_at") : null,
        promise_type: existingHold.promise_type as DeliverySlotPromiseType,
        expires_at: toDate(existingHold.expires_at, "expires_at"),
      }
      await service.deleteSlotHolds(existingHold.id)
    }

    return new StepResponse<SlotBookingDTO, BookCompensation>(
      booking as unknown as SlotBookingDTO,
      {
        action: "created",
        booking_id: booking.id,
        consumed_hold: consumedHold,
      }
    )
  },
  async (compensation, { container }) => {
    if (!compensation || compensation.action !== "created") {
      return
    }
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    await service.deleteSlotBookings(compensation.booking_id)
    if (
      compensation.consumed_hold &&
      compensation.consumed_hold.expires_at.getTime() > Date.now()
    ) {
      await service.createSlotHolds(compensation.consumed_hold)
    }
  }
)
