import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  MercurModules,
  SlotOverrideDTO,
  SlotWindowDefinition,
} from "@mercurjs/types"

import {
  DeliverySlotModuleService,
  encodeOverrideWindows,
  isValidDateString,
  parseOverrideWindows,
  validateSlotWindow,
} from "../../../modules/delivery-slot"

export type UpsertSlotOverrideStepInput = {
  stock_location_id: string
  date: string
  is_closed?: boolean
  capacity_override?: number | null
  windows?: SlotWindowDefinition[] | null
}

type PreviousOverrideSnapshot = {
  id: string
  is_closed: boolean
  capacity_override: number | null
  windows: Record<string, unknown> | null
}

type UpsertOverrideCompensation =
  | { action: "created"; id: string }
  | { action: "updated"; previous: PreviousOverrideSnapshot }

const toDto = (row: {
  id: string
  stock_location_id: string
  date: string
  is_closed: boolean
  capacity_override: number | null
  windows: Record<string, unknown> | null
  created_at: Date | string
  updated_at: Date | string
}): SlotOverrideDTO => ({
  id: row.id,
  stock_location_id: row.stock_location_id,
  date: row.date,
  is_closed: row.is_closed,
  capacity_override: row.capacity_override,
  windows: parseOverrideWindows(row.windows),
  created_at: row.created_at,
  updated_at: row.updated_at,
})

/**
 * Creates or updates a per-date override keyed by `(stock_location_id, date)`.
 */
export const upsertSlotOverrideStep = createStep(
  "upsert-slot-override",
  async (input: UpsertSlotOverrideStepInput, { container }) => {
    if (!input.stock_location_id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "stock_location_id is required."
      )
    }
    if (!isValidDateString(input.date)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Invalid override date "${input.date}"; expected YYYY-MM-DD.`
      )
    }
    if (
      input.capacity_override !== null &&
      input.capacity_override !== undefined &&
      (!Number.isInteger(input.capacity_override) || input.capacity_override < 0)
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "capacity_override must be a non-negative integer."
      )
    }
    if (input.windows) {
      const seenStarts = new Set<string>()
      for (const window of input.windows) {
        validateSlotWindow(window)
        if (seenStarts.has(window.start_time)) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `Duplicate window start_time "${window.start_time}" in override.`
          )
        }
        seenStarts.add(window.start_time)
      }
    }

    const isClosed = input.is_closed ?? false
    const capacityOverride =
      input.capacity_override === undefined ? null : input.capacity_override
    const encodedWindows = encodeOverrideWindows(input.windows)

    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const existingList = await service.listSlotOverrides(
      {
        stock_location_id: input.stock_location_id,
        date: input.date,
      },
      { take: 1 }
    )
    const existing = existingList[0] ?? null

    if (existing) {
      const previous: PreviousOverrideSnapshot = {
        id: existing.id,
        is_closed: existing.is_closed,
        capacity_override: existing.capacity_override,
        windows: (existing.windows as Record<string, unknown> | null) ?? null,
      }
      const updated = await service.updateSlotOverrides({
        id: existing.id,
        is_closed: isClosed,
        capacity_override: capacityOverride,
        windows: encodedWindows,
      })
      return new StepResponse<SlotOverrideDTO, UpsertOverrideCompensation>(
        toDto(updated),
        { action: "updated", previous }
      )
    }

    const created = await service.createSlotOverrides({
      stock_location_id: input.stock_location_id,
      date: input.date,
      is_closed: isClosed,
      capacity_override: capacityOverride,
      windows: encodedWindows,
    })

    return new StepResponse<SlotOverrideDTO, UpsertOverrideCompensation>(
      toDto(created),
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
      await service.deleteSlotOverrides(compensation.id)
      return
    }
    await service.updateSlotOverrides(compensation.previous)
  }
)
