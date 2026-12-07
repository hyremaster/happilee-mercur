import { MedusaError } from "@medusajs/framework/utils"
import {
  DeliveryChargeCalculationResult,
  DeliveryDistanceTier,
  DeliverySlotSurchargeMap,
} from "@mercurjs/types"

export type DeliveryChargeRuleLike = {
  base_amount: number
  distance_tiers: DeliveryDistanceTier[]
  free_above_subtotal: number | null
  slot_type_surcharge: DeliverySlotSurchargeMap
  is_active: boolean
}

export type ChargeSlotType = "standard" | "express" | "within_12h"

function isTier(value: unknown): value is DeliveryDistanceTier {
  if (!value || typeof value !== "object") {
    return false
  }
  const c = value as Record<string, unknown>
  return (
    typeof c.up_to_km === "number" &&
    Number.isFinite(c.up_to_km) &&
    c.up_to_km > 0 &&
    typeof c.amount === "number" &&
    Number.isFinite(c.amount) &&
    c.amount >= 0
  )
}

export function parseDistanceTiers(
  raw: Record<string, unknown> | DeliveryDistanceTier[] | null | undefined
): DeliveryDistanceTier[] {
  if (!raw) {
    return []
  }
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { items?: unknown }).items)
      ? ((raw as { items: unknown[] }).items)
      : []

  return list
    .filter(isTier)
    .map((t) => ({ up_to_km: t.up_to_km, amount: t.amount }))
    .sort((a, b) => a.up_to_km - b.up_to_km)
}

export function encodeDistanceTiers(
  tiers: DeliveryDistanceTier[] | null | undefined
): Record<string, unknown> | null {
  if (!tiers) {
    return null
  }
  const sorted = [...tiers].sort((a, b) => a.up_to_km - b.up_to_km)
  return { items: sorted }
}

export function parseSlotTypeSurcharge(
  raw: Record<string, unknown> | null | undefined
): DeliverySlotSurchargeMap {
  if (!raw || typeof raw !== "object") {
    return {}
  }
  const out: DeliverySlotSurchargeMap = {}
  if (typeof raw.express === "number" && Number.isFinite(raw.express) && raw.express >= 0) {
    out.express = raw.express
  }
  if (
    typeof raw.within_12h === "number" &&
    Number.isFinite(raw.within_12h) &&
    raw.within_12h >= 0
  ) {
    out.within_12h = raw.within_12h
  }
  return out
}

export function validateDeliveryChargeRule(input: {
  base_amount: number
  distance_tiers?: DeliveryDistanceTier[]
  free_above_subtotal?: number | null
  slot_type_surcharge?: DeliverySlotSurchargeMap
}): void {
  if (!Number.isFinite(input.base_amount) || input.base_amount < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "base_amount must be a non-negative number."
    )
  }
  if (
    input.free_above_subtotal !== null &&
    input.free_above_subtotal !== undefined &&
    (!Number.isFinite(input.free_above_subtotal) || input.free_above_subtotal < 0)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "free_above_subtotal must be a non-negative number or null."
    )
  }
  for (const tier of input.distance_tiers ?? []) {
    if (!Number.isFinite(tier.up_to_km) || tier.up_to_km <= 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Each distance tier up_to_km must be greater than 0."
      )
    }
    if (!Number.isFinite(tier.amount) || tier.amount < 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Each distance tier amount must be non-negative."
      )
    }
  }
  const surcharge = input.slot_type_surcharge ?? {}
  if (
    surcharge.express !== undefined &&
    (!Number.isFinite(surcharge.express) || surcharge.express < 0)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Express surcharge must be non-negative."
    )
  }
  if (
    surcharge.within_12h !== undefined &&
    (!Number.isFinite(surcharge.within_12h) || surcharge.within_12h < 0)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Within-12h surcharge must be non-negative."
    )
  }
}

/**
 * Computes delivery charge and free-delivery nudge from a seller's active rule
 * (P06 §4, FR-DCH-001, FR-DEL-008, FR-CART-005).
 *
 * - Base + matching distance tier are waived when `subtotal >= free_above_subtotal`.
 * - Express / within-12h slot surcharges still apply on top when selected.
 */
export function calculateDeliveryCharge(input: {
  rule: DeliveryChargeRuleLike | null | undefined
  subtotal: number
  distance_km?: number | null
  slot_type?: ChargeSlotType | null
}): DeliveryChargeCalculationResult {
  const rule = input.rule
  if (!rule || !rule.is_active) {
    return {
      amount: 0,
      base_amount: 0,
      distance_amount: 0,
      surcharge_amount: 0,
      is_free_delivery: true,
      free_delivery_remaining: null,
    }
  }

  const subtotal = Math.max(0, Number.isFinite(input.subtotal) ? input.subtotal : 0)
  const tiers = [...rule.distance_tiers].sort((a, b) => a.up_to_km - b.up_to_km)

  let rawDistanceAmount = 0
  if (
    tiers.length > 0 &&
    typeof input.distance_km === "number" &&
    Number.isFinite(input.distance_km) &&
    input.distance_km >= 0
  ) {
    const matched =
      tiers.find((t) => (input.distance_km as number) <= t.up_to_km) ??
      tiers[tiers.length - 1]
    rawDistanceAmount = matched.amount
  }

  const freeThreshold = rule.free_above_subtotal
  const isFree =
    freeThreshold !== null && freeThreshold !== undefined && subtotal >= freeThreshold
  const freeDeliveryRemaining =
    freeThreshold !== null && freeThreshold !== undefined
      ? Math.max(0, freeThreshold - subtotal)
      : null

  const baseAmount = isFree ? 0 : rule.base_amount
  const distanceAmount = isFree ? 0 : rawDistanceAmount

  const surchargeMap = rule.slot_type_surcharge ?? {}
  let surchargeAmount = 0
  if (input.slot_type === "express" && typeof surchargeMap.express === "number") {
    surchargeAmount = surchargeMap.express
  } else if (
    input.slot_type === "within_12h" &&
    typeof surchargeMap.within_12h === "number"
  ) {
    surchargeAmount = surchargeMap.within_12h
  }

  return {
    amount: Math.max(0, baseAmount + distanceAmount + surchargeAmount),
    base_amount: baseAmount,
    distance_amount: distanceAmount,
    surcharge_amount: surchargeAmount,
    is_free_delivery: isFree,
    free_delivery_remaining: freeDeliveryRemaining,
  }
}

/** Great-circle distance in km between two WGS84 points. */
export function haversineDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(b.latitude - a.latitude)
  const dLng = rad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
