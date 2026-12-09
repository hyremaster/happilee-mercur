import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  DeliverySlotType,
  MercurModules,
  SlotTemplateDTO,
} from "@mercurjs/types"

import {
  DeliverySlotModuleService,
  validateSlotWindow,
} from "../../../modules/delivery-slot"

export type UpsertSlotTemplateStepInput = {
  stock_location_id: string
  weekday: number
  start_time: string
  end_time: string
  cutoff_minutes?: number
  capacity: number
  type?: DeliverySlotType
  is_active?: boolean
}

type PreviousTemplateSnapshot = {
  id: string
  end_time: string
  cutoff_minutes: number
  capacity: number
  type: DeliverySlotType
  is_active: boolean
}

type UpsertTemplateCompensation =
  | { action: "created"; id: string }
  | { action: "updated"; previous: PreviousTemplateSnapshot }

/**
 * Creates or updates a recurring slot template keyed by
 * `(stock_location_id, weekday, start_time)`.
 */
export const upsertSlotTemplateStep = createStep(
  "upsert-slot-template",
  async (input: UpsertSlotTemplateStepInput, { container }) => {
    if (!input.stock_location_id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "stock_location_id is required."
      )
    }
    if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "weekday must be an integer between 0 (Sunday) and 6 (Saturday)."
      )
    }

    const cutoffMinutes = input.cutoff_minutes ?? 0
    const type = input.type ?? DeliverySlotType.STANDARD
    const isActive = input.is_active ?? true

    validateSlotWindow({
      start_time: input.start_time,
      end_time: input.end_time,
      cutoff_minutes: cutoffMinutes,
      capacity: input.capacity,
      type,
    })

    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const existingList = await service.listSlotTemplates(
      {
        stock_location_id: input.stock_location_id,
        weekday: input.weekday,
        start_time: input.start_time,
      },
      { take: 1 }
    )
    const existing = existingList[0] ?? null

    if (existing) {
      const previous: PreviousTemplateSnapshot = {
        id: existing.id,
        end_time: existing.end_time,
        cutoff_minutes: existing.cutoff_minutes,
        capacity: existing.capacity,
        type: existing.type as DeliverySlotType,
        is_active: existing.is_active,
      }
      const updated = await service.updateSlotTemplates({
        id: existing.id,
        end_time: input.end_time,
        cutoff_minutes: cutoffMinutes,
        capacity: input.capacity,
        type,
        is_active: isActive,
      })
      return new StepResponse<SlotTemplateDTO, UpsertTemplateCompensation>(
        updated as unknown as SlotTemplateDTO,
        { action: "updated", previous }
      )
    }

    const created = await service.createSlotTemplates({
      stock_location_id: input.stock_location_id,
      weekday: input.weekday,
      start_time: input.start_time,
      end_time: input.end_time,
      cutoff_minutes: cutoffMinutes,
      capacity: input.capacity,
      type,
      is_active: isActive,
    })

    return new StepResponse<SlotTemplateDTO, UpsertTemplateCompensation>(
      created as unknown as SlotTemplateDTO,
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
      await service.deleteSlotTemplates(compensation.id)
      return
    }
    await service.updateSlotTemplates(compensation.previous)
  }
)
