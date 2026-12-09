import { randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"

import { ILockingModule } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  DeliverySlotBookingStatus,
  DeliverySlotPromiseType,
  MercurModules,
} from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  DeliverySlotModuleService,
  computeRemainingCapacity,
  parseSlotKey,
  slotLockKey,
} from "../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { LocationSlotDetail } from "../utils/cart-slot-routing"
import { resolveWithin12hForLocation } from "../utils/within-12h-location"
import {
  SLOT_LOCK_RETRY_INTERVAL_SECONDS,
  SLOT_LOCK_TIMEOUT_SECONDS,
  SLOT_LOCK_TTL_SECONDS,
} from "../workflows/hold-delivery-slot"

export type BookCartDeliverySlotStepInput = {
  cart_id: string
  cart_metadata?: Record<string, unknown> | null
  seller_orders_map: Record<string, string>
  fulfilment_locations_by_order: Record<string, string>
}

export type BookedOrderSlotSummary = {
  slot_key: string
  slot_start: string
  slot_end: string
  promise_type: DeliverySlotPromiseType
}

export type BookCartDeliverySlotStepOutput = {
  by_order: Record<string, BookedOrderSlotSummary>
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

type BookCartSlotCompensation = {
  booking_id: string
  consumed_hold: ConsumedHoldSnapshot | null
}

/**
 * Books the cart's selected delivery slot during cart completion (P06 §3,
 * FR-CHK-009). Serialized on `slot:<slot_key>` via `Modules.LOCKING`.
 *
 * - If the cart has neither a `SlotHold` nor `metadata.delivery_slot_key`,
 *   returns empty (pickup orders / stores not using delivery slots).
 * - If the hold expired and capacity is now gone (or cut-off passed), throws a
 *   clear error so the customer can re-pick before any order/payment is created.
 * - Compensation deletes the booking and restores an unexpired hold if payment
 *   authorization or a later completion step fails.
 */
export const bookCartDeliverySlotStep = createStep(
  "book-cart-delivery-slot",
  async (input: BookCartDeliverySlotStepInput, { container }) => {
    const slotService = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const existingHold = await slotService.getHoldByCartId(input.cart_id)
    const stampedKey =
      typeof input.cart_metadata?.delivery_slot_key === "string"
        ? input.cart_metadata.delivery_slot_key
        : null
    const slotKey = existingHold?.slot_key ?? stampedKey

    if (!slotKey) {
      return new StepResponse<BookCartDeliverySlotStepOutput, BookCartSlotCompensation | null>(
        { by_order: {} },
        null
      )
    }

    const parsed = parseSlotKey(slotKey)
    const orderEntries = Object.entries(input.seller_orders_map)
    const matchedOrderId =
      orderEntries.find(
        ([, orderId]) =>
          input.fulfilment_locations_by_order[orderId] === parsed.stock_location_id
      )?.[1] ?? (orderEntries.length === 1 ? orderEntries[0][1] : null)

    if (!matchedOrderId) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Selected delivery slot does not match any fulfilling branch in this cart."
      )
    }

    const locking = container.resolve<ILockingModule>(Modules.LOCKING)
    const lockKey = slotLockKey(slotKey)
    const ownerId = `book:${input.cart_id}:${randomUUID()}`
    const tryUntil = Date.now() + SLOT_LOCK_TIMEOUT_SECONDS * 1000

    while (true) {
      try {
        await locking.acquire(lockKey, { ownerId, expire: SLOT_LOCK_TTL_SECONDS })
        break
      } catch (err) {
        if (Date.now() >= tryUntil) {
          throw err
        }
        await delay(SLOT_LOCK_RETRY_INTERVAL_SECONDS * 1000)
      }
    }

    try {
      const now = new Date()
      const freshHold = await slotService.getHoldByCartId(input.cart_id)
      const hasActiveHoldForSlot = Boolean(
        freshHold &&
          freshHold.slot_key === slotKey &&
          new Date(freshHold.expires_at).getTime() > now.getTime()
      )

      const profileService = container.resolve<MarketplaceProfileModuleService>(
        MercurModules.MARKETPLACE_PROFILE
      )
      const [detail] = await profileService.listStoreLocationDetails(
        { stock_location_id: parsed.stock_location_id },
        { take: 1 }
      )
      const locationDetail = (detail as unknown as LocationSlotDetail | undefined) ?? null
      const timezone = locationDetail?.timezone || DEFAULT_SLOT_TIMEZONE

      let startsAt: Date
      let endsAt: Date
      let promiseType: DeliverySlotPromiseType

      if (parsed.is_within_12h) {
        const option = await resolveWithin12hForLocation(
          container,
          parsed.stock_location_id,
          locationDetail,
          { now, exclude_cart_id: input.cart_id }
        )
        const capacity = locationDetail?.within12h_capacity ?? 0
        const usage = await slotService.getSlotUsage(slotKey, {
          now,
          exclude_cart_id: input.cart_id,
        })
        const remaining = computeRemainingCapacity({
          capacity,
          booked: usage.booked,
          active_holds: usage.active_holds,
        })
        if (capacity <= 0 || remaining <= 0) {
          throw new MedusaError(
            MedusaError.Types.CONFLICT,
            hasActiveHoldForSlot
              ? "This delivery slot is full. Please pick another slot."
              : "Your delivery slot hold expired and the slot is now full. Please pick another slot."
          )
        }
        startsAt =
          hasActiveHoldForSlot && freshHold?.starts_at
            ? new Date(freshHold.starts_at)
            : option?.starts_at ?? now
        endsAt =
          hasActiveHoldForSlot && freshHold?.ends_at
            ? new Date(freshHold.ends_at)
            : option?.ends_at ?? new Date(now.getTime() + 12 * 60 * 60 * 1000)
        promiseType = DeliverySlotPromiseType.WITHIN_12H
      } else {
        const { is_closed, slot } = await slotService.resolveSingleSlot({
          slot_key: slotKey,
          now,
          exclude_cart_id: input.cart_id,
          timezone,
        })
        if (is_closed) {
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            "Delivery is closed on this date. Please pick another slot."
          )
        }
        if (!slot) {
          throw new MedusaError(
            MedusaError.Types.NOT_FOUND,
            "Selected delivery slot is no longer available. Please pick another slot."
          )
        }
        if (slot.remaining <= 0) {
          throw new MedusaError(
            MedusaError.Types.CONFLICT,
            hasActiveHoldForSlot
              ? "This delivery slot is full. Please pick another slot."
              : "Your delivery slot hold expired and the slot is now full. Please pick another slot."
          )
        }
        if (!hasActiveHoldForSlot && slot.reason === "past_cutoff") {
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            "Your delivery slot hold expired and the slot is past its cut-off time. Please pick another slot."
          )
        }
        startsAt = slot.starts_at
        endsAt = slot.ends_at
        promiseType = DeliverySlotPromiseType.SLOT
      }

      const booking = await slotService.createSlotBookings({
        slot_key: slotKey,
        order_id: matchedOrderId,
        stock_location_id: parsed.stock_location_id,
        starts_at: startsAt,
        ends_at: endsAt,
        promise_type: promiseType,
        status: DeliverySlotBookingStatus.BOOKED,
      })

      let consumedHold: ConsumedHoldSnapshot | null = null
      if (freshHold) {
        consumedHold = {
          slot_key: freshHold.slot_key,
          stock_location_id: freshHold.stock_location_id,
          cart_id: freshHold.cart_id,
          starts_at: freshHold.starts_at ? new Date(freshHold.starts_at) : null,
          ends_at: freshHold.ends_at ? new Date(freshHold.ends_at) : null,
          promise_type: freshHold.promise_type as DeliverySlotPromiseType,
          expires_at: new Date(freshHold.expires_at),
        }
        await slotService.deleteSlotHolds(freshHold.id)
      }

      return new StepResponse<
        BookCartDeliverySlotStepOutput,
        BookCartSlotCompensation | null
      >(
        {
          by_order: {
            [matchedOrderId]: {
              slot_key: slotKey,
              slot_start: startsAt.toISOString(),
              slot_end: endsAt.toISOString(),
              promise_type: promiseType,
            },
          },
        },
        { booking_id: booking.id, consumed_hold: consumedHold }
      )
    } finally {
      await locking.release(lockKey, { ownerId }).catch(() => undefined)
    }
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const slotService = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    await slotService.deleteSlotBookings(compensation.booking_id)
    if (
      compensation.consumed_hold &&
      compensation.consumed_hold.expires_at.getTime() > Date.now()
    ) {
      await slotService.createSlotHolds(compensation.consumed_hold)
    }
  }
)
