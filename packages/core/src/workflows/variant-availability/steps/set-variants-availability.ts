import { Link } from "@medusajs/framework/modules-sdk"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MercurModules } from "@mercurjs/types"

import VariantAvailabilityModuleService from "../../../modules/variant-availability/service"

export type SetVariantsAvailabilityStepInput = {
  variant_ids: string[]
  is_available: boolean
  unavailable_until?: Date | null
}

type AvailabilityRecord = { id: string; is_available: boolean; unavailable_until: Date | null }

type Undo = {
  previous: AvailabilityRecord[]
  created: { variant_id: string; id: string }[]
}

/**
 * Set the same availability on many variants at once (create-or-update each
 * variant's record). Marking available clears `unavailable_until`.
 */
export const setVariantsAvailabilityStep = createStep(
  "set-variants-availability",
  async (input: SetVariantsAvailabilityStepInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const service = container.resolve<VariantAvailabilityModuleService>(
      MercurModules.VARIANT_AVAILABILITY
    )
    const unavailableUntil = input.is_available ? null : input.unavailable_until ?? null

    const { data: variants } = await query.graph({
      entity: "variant",
      fields: [
        "id",
        "variant_availability.id",
        "variant_availability.is_available",
        "variant_availability.unavailable_until",
      ],
      filters: { id: input.variant_ids },
    })
    const rows = variants as {
      id: string
      variant_availability?: AvailabilityRecord | null
    }[]

    const existing = rows.filter((row) => row.variant_availability).map((row) => row.variant_availability!)
    const missing = rows.filter((row) => !row.variant_availability).map((row) => row.id)

    const updated = existing.length
      ? await service.updateVariantAvailabilities(
          existing.map((record) => ({
            id: record.id,
            is_available: input.is_available,
            unavailable_until: unavailableUntil,
          }))
        )
      : []

    const created = missing.length
      ? await service.createVariantAvailabilities(
          missing.map(() => ({ is_available: input.is_available, unavailable_until: unavailableUntil }))
        )
      : []
    const pairs = missing.map((variantId, index) => ({ variant_id: variantId, id: created[index].id }))
    if (pairs.length) {
      const link: Link = container.resolve(ContainerRegistrationKeys.LINK)
      await link.create(
        pairs.map((pair) => ({
          [Modules.PRODUCT]: { product_variant_id: pair.variant_id },
          [MercurModules.VARIANT_AVAILABILITY]: { variant_availability_id: pair.id },
        }))
      )
    }

    const recordOf = new Map<string, AvailabilityRecord>()
    rows.forEach((row) => {
      if (row.variant_availability) {
        const after = updated.find((u) => u.id === row.variant_availability!.id)
        if (after) {
          recordOf.set(row.id, after)
        }
      }
    })
    pairs.forEach((pair, index) => recordOf.set(pair.variant_id, created[index]))

    return new StepResponse<
      { variant_id: string; is_available: boolean; unavailable_until: Date | null }[],
      Undo
    >(
      rows.map((row) => ({
        variant_id: row.id,
        is_available: recordOf.get(row.id)?.is_available ?? input.is_available,
        unavailable_until: recordOf.get(row.id)?.unavailable_until ?? unavailableUntil,
      })),
      { previous: existing, created: pairs }
    )
  },
  async (undo, { container }) => {
    if (!undo) {
      return
    }
    const service = container.resolve<VariantAvailabilityModuleService>(
      MercurModules.VARIANT_AVAILABILITY
    )
    if (undo.previous.length) {
      await service.updateVariantAvailabilities(
        undo.previous.map((record) => ({
          id: record.id,
          is_available: record.is_available,
          unavailable_until: record.unavailable_until,
        }))
      )
    }
    if (undo.created.length) {
      const link: Link = container.resolve(ContainerRegistrationKeys.LINK)
      await link.dismiss(
        undo.created.map((pair) => ({
          [Modules.PRODUCT]: { product_variant_id: pair.variant_id },
          [MercurModules.VARIANT_AVAILABILITY]: { variant_availability_id: pair.id },
        }))
      )
      await service.deleteVariantAvailabilities(undo.created.map((pair) => pair.id))
    }
  }
)
