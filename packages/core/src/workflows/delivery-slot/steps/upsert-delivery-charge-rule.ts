import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  DeliveryChargeRuleDTO,
  DeliveryDistanceTier,
  DeliverySlotSurchargeMap,
  MercurModules,
} from "@mercurjs/types"

import {
  DeliverySlotModuleService,
  encodeDistanceTiers,
  parseDistanceTiers,
  parseSlotTypeSurcharge,
  validateDeliveryChargeRule,
} from "../../../modules/delivery-slot"

export type UpsertDeliveryChargeRuleStepInput = {
  seller_id: string
  base_amount: number
  distance_tiers?: DeliveryDistanceTier[]
  free_above_subtotal?: number | null
  slot_type_surcharge?: DeliverySlotSurchargeMap
  is_active?: boolean
}

type PreviousChargeRuleSnapshot = {
  id: string
  base_amount: number
  distance_tiers: Record<string, unknown> | null
  free_above_subtotal: number | null
  slot_type_surcharge: Record<string, unknown> | null
  is_active: boolean
}

type UpsertChargeRuleCompensation =
  | { action: "created"; id: string }
  | { action: "updated"; previous: PreviousChargeRuleSnapshot }

const toDto = (row: {
  id: string
  seller_id: string
  base_amount: number
  distance_tiers: Record<string, unknown> | null
  free_above_subtotal: number | null
  slot_type_surcharge: Record<string, unknown> | null
  is_active: boolean
  created_at: Date | string
  updated_at: Date | string
}): DeliveryChargeRuleDTO => ({
  id: row.id,
  seller_id: row.seller_id,
  base_amount: row.base_amount,
  distance_tiers: parseDistanceTiers(row.distance_tiers),
  free_above_subtotal: row.free_above_subtotal,
  slot_type_surcharge: parseSlotTypeSurcharge(row.slot_type_surcharge),
  is_active: row.is_active,
  created_at: row.created_at,
  updated_at: row.updated_at,
})

/** Creates or updates a seller's delivery charge rule with compensation. */
export const upsertDeliveryChargeRuleStep = createStep(
  "upsert-delivery-charge-rule",
  async (input: UpsertDeliveryChargeRuleStepInput, { container }) => {
    if (!input.seller_id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "seller_id is required."
      )
    }

    validateDeliveryChargeRule({
      base_amount: input.base_amount,
      distance_tiers: input.distance_tiers,
      free_above_subtotal: input.free_above_subtotal,
      slot_type_surcharge: input.slot_type_surcharge,
    })

    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    const [existing] = await service.listDeliveryChargeRules(
      { seller_id: input.seller_id },
      { take: 1 }
    )

    const encodedTiers = encodeDistanceTiers(input.distance_tiers ?? [])
    const freeAbove =
      input.free_above_subtotal === undefined ? null : input.free_above_subtotal
    const encodedSurcharge: Record<string, unknown> = {
      ...(input.slot_type_surcharge?.express !== undefined
        ? { express: input.slot_type_surcharge.express }
        : {}),
      ...(input.slot_type_surcharge?.within_12h !== undefined
        ? { within_12h: input.slot_type_surcharge.within_12h }
        : {}),
    }
    const isActive = input.is_active ?? true

    if (existing) {
      const previous: PreviousChargeRuleSnapshot = {
        id: existing.id,
        base_amount: existing.base_amount,
        distance_tiers:
          (existing.distance_tiers as Record<string, unknown> | null) ?? null,
        free_above_subtotal: existing.free_above_subtotal,
        slot_type_surcharge:
          (existing.slot_type_surcharge as Record<string, unknown> | null) ??
          null,
        is_active: existing.is_active,
      }
      const updated = await service.updateDeliveryChargeRules({
        id: existing.id,
        base_amount: input.base_amount,
        distance_tiers: encodedTiers,
        free_above_subtotal: freeAbove,
        slot_type_surcharge: encodedSurcharge,
        is_active: isActive,
      })
      return new StepResponse<DeliveryChargeRuleDTO, UpsertChargeRuleCompensation>(
        toDto(updated),
        { action: "updated", previous }
      )
    }

    const created = await service.createDeliveryChargeRules({
      seller_id: input.seller_id,
      base_amount: input.base_amount,
      distance_tiers: encodedTiers,
      free_above_subtotal: freeAbove,
      slot_type_surcharge: encodedSurcharge,
      is_active: isActive,
    })

    return new StepResponse<DeliveryChargeRuleDTO, UpsertChargeRuleCompensation>(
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
      await service.deleteDeliveryChargeRules(compensation.id)
      return
    }
    await service.updateDeliveryChargeRules(compensation.previous)
  }
)
