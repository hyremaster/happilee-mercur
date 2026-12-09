import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  DeliverySlotPromiseType,
  MercurModules,
  SlotHoldDTO,
} from "@mercurjs/types"

import {
  DEFAULT_SLOT_HOLD_TTL_MINUTES,
  DeliverySlotModuleService,
  computeRemainingCapacity,
  parseSlotKey,
} from "../../../modules/delivery-slot"

export type VirtualSlotInput = {
  capacity: number
  starts_at: Date | string
  ends_at: Date | string
  promise_type: DeliverySlotPromiseType
}

export type HoldDeliverySlotStepInput = {
  slot_key: string
  cart_id: string
  ttl_minutes?: number
  timezone?: string
  virtual_slot?: VirtualSlotInput
  now?: Date | string
}

type PreviousHoldSnapshot = {
  id: string
  slot_key: string
  stock_location_id: string
  cart_id: string
  starts_at: Date | null
  ends_at: Date | null
  promise_type: DeliverySlotPromiseType
  expires_at: Date
}

type HoldCompensation =
  | { action: "created"; id: string }
  | { action: "updated"; previous: PreviousHoldSnapshot }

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
 * Reserves one order of capacity on `slot_key` for `cart_id`, replacing any
 * existing hold on that cart. Must be called inside `acquireLockStep` on
 * `slot:<slot_key>` so concurrent callers serialize cleanly (P06 §1, D-027).
 */
export const holdDeliverySlotStep = createStep(
  "hold-delivery-slot",
  async (input: HoldDeliverySlotStepInput, { container }) => {
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const parsed = parseSlotKey(input.slot_key)
    const now = input.now ? toDate(input.now, "now") : new Date()
    const ttlMinutes = input.ttl_minutes ?? DEFAULT_SLOT_HOLD_TTL_MINUTES
    if (!Number.isFinite(ttlMinutes) || ttlMinutes <= 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Hold TTL must be a positive number of minutes."
      )
    }

    let startsAt: Date
    let endsAt: Date
    let promiseType: DeliverySlotPromiseType

    if (parsed.is_within_12h) {
      if (!input.virtual_slot) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "virtual_slot capacity and window are required for within_12h holds."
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
      if (!slot.available) {
        if (slot.reason === "past_cutoff") {
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            "This delivery slot is past its cut-off time."
          )
        }
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "This delivery slot is full."
        )
      }
      startsAt = slot.starts_at
      endsAt = slot.ends_at
      promiseType = DeliverySlotPromiseType.SLOT
    }

    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000)
    const existing = await service.getHoldByCartId(input.cart_id)

    if (existing) {
      const previous: PreviousHoldSnapshot = {
        id: existing.id,
        slot_key: existing.slot_key,
        stock_location_id: existing.stock_location_id,
        cart_id: existing.cart_id,
        starts_at: existing.starts_at ? toDate(existing.starts_at, "starts_at") : null,
        ends_at: existing.ends_at ? toDate(existing.ends_at, "ends_at") : null,
        promise_type: existing.promise_type as DeliverySlotPromiseType,
        expires_at: toDate(existing.expires_at, "expires_at"),
      }
      const updated = await service.updateSlotHolds({
        id: existing.id,
        slot_key: input.slot_key,
        stock_location_id: parsed.stock_location_id,
        starts_at: startsAt,
        ends_at: endsAt,
        promise_type: promiseType,
        expires_at: expiresAt,
      })
      return new StepResponse<SlotHoldDTO, HoldCompensation>(
        updated as unknown as SlotHoldDTO,
        { action: "updated", previous }
      )
    }

    const created = await service.createSlotHolds({
      slot_key: input.slot_key,
      stock_location_id: parsed.stock_location_id,
      cart_id: input.cart_id,
      starts_at: startsAt,
      ends_at: endsAt,
      promise_type: promiseType,
      expires_at: expiresAt,
    })

    return new StepResponse<SlotHoldDTO, HoldCompensation>(
      created as unknown as SlotHoldDTO,
      { action: "created", id: created.id }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    if (compensation.action === "created") {
      await service.deleteSlotHolds(compensation.id)
      return
    }
    await service.updateSlotHolds({
      id: compensation.previous.id,
      slot_key: compensation.previous.slot_key,
      stock_location_id: compensation.previous.stock_location_id,
      starts_at: compensation.previous.starts_at,
      ends_at: compensation.previous.ends_at,
      promise_type: compensation.previous.promise_type,
      expires_at: compensation.previous.expires_at,
    })
  }
)
