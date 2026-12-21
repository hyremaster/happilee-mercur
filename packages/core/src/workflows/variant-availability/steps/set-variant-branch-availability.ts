import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MercurModules } from "@mercurjs/types"

import VariantAvailabilityModuleService from "../../../modules/variant-availability/service"

export type SetVariantBranchAvailabilityStepInput = {
  variant_ids: string[]
  location_ids: string[]
  is_available: boolean
  /** Only when switching off: back on sale by itself at this time. */
  unavailable_until?: Date | null
  changed_by?: string | null
}

type Row = {
  id: string
  variant_id: string
  stock_location_id: string
  unavailable_until: Date | null
  changed_by: string | null
}

/**
 * Switch variants off (create or update a row per variant × branch) or back
 * on (delete those rows) at the given branches. Store-wide availability and
 * stock are left alone.
 */
export const setVariantBranchAvailabilityStep = createStep(
  "set-variant-branch-availability",
  async (input: SetVariantBranchAvailabilityStepInput, { container }) => {
    const service = container.resolve<VariantAvailabilityModuleService>(MercurModules.VARIANT_AVAILABILITY)
    const existing = (await service.listVariantLocationAvailabilities(
      { variant_id: input.variant_ids, stock_location_id: input.location_ids },
      { take: null }
    )) as Row[]
    const byKey = new Map(existing.map((row) => [`${row.variant_id}:${row.stock_location_id}`, row]))

    if (input.is_available) {
      if (existing.length) {
        await service.deleteVariantLocationAvailabilities(existing.map((row) => row.id))
      }
      return new StepResponse({ off: [] as Row[] }, { removed: existing, created: [] as string[], updated: [] as Row[] })
    }

    const until = input.unavailable_until ?? null
    const toUpdate = existing.map((row) => ({ id: row.id, unavailable_until: until, changed_by: input.changed_by ?? null }))
    const toCreate = input.variant_ids.flatMap((variantId) =>
      input.location_ids
        .filter((locationId) => !byKey.has(`${variantId}:${locationId}`))
        .map((locationId) => ({
          variant_id: variantId,
          stock_location_id: locationId,
          unavailable_until: until,
          changed_by: input.changed_by ?? null,
        }))
    )
    const updated = toUpdate.length ? ((await service.updateVariantLocationAvailabilities(toUpdate)) as Row[]) : []
    const created = toCreate.length ? ((await service.createVariantLocationAvailabilities(toCreate)) as Row[]) : []
    return new StepResponse(
      { off: [...updated, ...created] },
      { removed: [] as Row[], created: created.map((row) => row.id), updated: existing }
    )
  },
  async (undo, { container }) => {
    if (!undo) {
      return
    }
    const service = container.resolve<VariantAvailabilityModuleService>(MercurModules.VARIANT_AVAILABILITY)
    if (undo.created.length) {
      await service.deleteVariantLocationAvailabilities(undo.created)
    }
    if (undo.updated.length) {
      await service.updateVariantLocationAvailabilities(
        undo.updated.map((row) => ({ id: row.id, unavailable_until: row.unavailable_until, changed_by: row.changed_by }))
      )
    }
    if (undo.removed.length) {
      await service.restoreVariantLocationAvailabilities(undo.removed.map((row) => row.id))
    }
  }
)
