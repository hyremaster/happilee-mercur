import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { DeliverySlotType, MercurModules } from "@mercurjs/types"

import { DeliverySlotModuleService } from "../../../modules/delivery-slot"

export type DeleteSlotTemplateStepInput = {
  id: string
  stock_location_id: string
}

type DeletedTemplateSnapshot = {
  stock_location_id: string
  weekday: number
  start_time: string
  end_time: string
  cutoff_minutes: number
  capacity: number
  type: DeliverySlotType
  is_active: boolean
}

export const deleteSlotTemplateStep = createStep(
  "delete-slot-template",
  async (input: DeleteSlotTemplateStepInput, { container }) => {
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const [existing] = await service.listSlotTemplates(
      { id: input.id, stock_location_id: input.stock_location_id },
      { take: 1 }
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Slot template "${input.id}" was not found for this branch.`
      )
    }
    const snapshot: DeletedTemplateSnapshot = {
      stock_location_id: existing.stock_location_id,
      weekday: existing.weekday,
      start_time: existing.start_time,
      end_time: existing.end_time,
      cutoff_minutes: existing.cutoff_minutes,
      capacity: existing.capacity,
      type: existing.type as DeliverySlotType,
      is_active: existing.is_active,
    }
    await service.deleteSlotTemplates(existing.id)
    return new StepResponse({ id: existing.id, deleted: true }, snapshot)
  },
  async (snapshot, { container }) => {
    if (!snapshot) {
      return
    }
    await container
      .resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)
      .createSlotTemplates(snapshot)
  }
)

export type DeleteSlotOverrideStepInput = {
  id: string
  stock_location_id: string
}

type DeletedOverrideSnapshot = {
  stock_location_id: string
  date: string
  is_closed: boolean
  capacity_override: number | null
  windows: Record<string, unknown> | null
}

export const deleteSlotOverrideStep = createStep(
  "delete-slot-override",
  async (input: DeleteSlotOverrideStepInput, { container }) => {
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const [existing] = await service.listSlotOverrides(
      { id: input.id, stock_location_id: input.stock_location_id },
      { take: 1 }
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Slot override "${input.id}" was not found for this branch.`
      )
    }
    const snapshot: DeletedOverrideSnapshot = {
      stock_location_id: existing.stock_location_id,
      date: existing.date,
      is_closed: existing.is_closed,
      capacity_override: existing.capacity_override,
      windows: (existing.windows as Record<string, unknown> | null) ?? null,
    }
    await service.deleteSlotOverrides(existing.id)
    return new StepResponse({ id: existing.id, deleted: true }, snapshot)
  },
  async (snapshot, { container }) => {
    if (!snapshot) {
      return
    }
    await container
      .resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)
      .createSlotOverrides(snapshot)
  }
)
