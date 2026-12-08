import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { DeliverySlotModuleService } from "../../../modules/delivery-slot"
import {
  CustomerLocation,
  findServingBranches,
  listSellerBranchIds,
} from "../../../workflows/marketplace-profile/utils/branch-serviceability"
import { availableUnitsByBranch } from "../../../workflows/routing/utils/resolve-fulfilment-location"
import {
  BranchDeliveryPromise,
  computeBranchDeliveryPromise,
} from "../../../workflows/delivery-slot"

type VariantPromiseEntry =
  | ({ available: true } & BranchDeliveryPromise)
  | { available: false; reason: "not_serviceable" | "out_of_stock" | "no_slots" }

function parseNumberParam(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined
  }
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

function parseVariantIds(query: Record<string, unknown>): string[] {
  const raw = query.variant_ids ?? query["variant_ids[]"]
  if (!raw) {
    return []
  }
  const items = Array.isArray(raw) ? raw : String(raw).split(",")
  return [
    ...new Set(
      items
        .map((v) => String(v).trim())
        .filter((v) => v.length > 0)
    ),
  ]
}

type PublicDeliveryCharge = {
  base_amount: number
  free_above_subtotal: number | null
  slot_type_surcharge: Record<string, number> | null
  currency_code: string
}

async function resolvePublicDeliveryCharge(
  scope: MedusaRequest["scope"],
  sellerId: string
): Promise<PublicDeliveryCharge | null> {
  const slotService = scope.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const rule = await slotService.getDeliveryChargeRuleBySellerId(sellerId)
  if (!rule || !rule.is_active) {
    return null
  }
  return {
    base_amount: Number(rule.base_amount ?? 0),
    free_above_subtotal:
      rule.free_above_subtotal === null || rule.free_above_subtotal === undefined
        ? null
        : Number(rule.free_above_subtotal),
    slot_type_surcharge:
      (rule.slot_type_surcharge as Record<string, number> | null) ?? null,
    currency_code: "inr",
  }
}

/**
 * GET /store/delivery-promise?lat=&lng=&postal_code=&variant_ids[]=
 *
 * Capacity-free PDP delivery estimate per variant (P06 §2, FR-CAT-005,
 * FR-SLOT-006, Q-P04). Respects `x-seller-handle` / `x-seller-id` store
 * scoping via `attachStoreSellerContext`.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const query = req.query as Record<string, unknown>
  const sellerId =
    req.store_seller_context?.seller_id ??
    (typeof query.seller_id === "string" ? query.seller_id.trim() : "")

  if (!sellerId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Pass x-seller-handle, x-seller-id, or seller_id to check delivery promise."
    )
  }

  const latitude = parseNumberParam(query.lat ?? query.latitude)
  const longitude = parseNumberParam(query.lng ?? query.longitude)
  const postalCode =
    typeof query.postal_code === "string" && query.postal_code.trim()
      ? query.postal_code.trim()
      : undefined

  if ((latitude === undefined) !== (longitude === undefined)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Send lat and lng together."
    )
  }
  if (!postalCode && latitude === undefined) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Send postal_code or lat/lng."
    )
  }

  const variantIds = parseVariantIds(query)
  const location: CustomerLocation = {
    ...(postalCode ? { postal_code: postalCode } : {}),
    ...(latitude !== undefined && longitude !== undefined
      ? { latitude, longitude }
      : {}),
  }

  const serving = await findServingBranches(req.scope, sellerId, location)
  if (!serving.deliverable) {
    const promises: Record<string, VariantPromiseEntry> = {}
    for (const id of variantIds) {
      promises[id] = { available: false, reason: "not_serviceable" }
    }
    res.json({
      deliverable: false,
      reason: serving.reason,
      promises,
    })
    return
  }

  const [candidateBranches, deliveryCharge] = await Promise.all([
    serving.branches.length > 0
      ? Promise.resolve(serving.branches)
      : listSellerBranchIds(req.scope, sellerId),
    resolvePublicDeliveryCharge(req.scope, sellerId),
  ])

  if (!variantIds.length) {
    const primary = candidateBranches[0]
    const computed = primary
      ? await computeBranchDeliveryPromise(req.scope, primary)
      : { promise: null, cache_hit: false }
    res.json({
      deliverable: true,
      location_id: primary ?? null,
      promise: computed.promise,
      delivery_charge: deliveryCharge,
      cache_hit: computed.cache_hit,
      promises: {},
    })
    return
  }

  // Check which variants manage inventory and their per-branch availability.
  const { data: variantRows } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "variant",
      fields: ["id", "manage_inventory"],
      filters: { id: variantIds },
    })
  const manageByVariant = new Map(
    (variantRows as { id: string; manage_inventory?: boolean }[]).map((v) => [
      v.id,
      v.manage_inventory ?? true,
    ])
  )

  const unitsByVariant =
    candidateBranches.length > 0
      ? await availableUnitsByBranch(req.scope, variantIds, candidateBranches)
      : new Map<string, Map<string, number>>()

  const chosenByVariant = new Map<string, string | null>()
  const uniqueChosenBranches = new Set<string>()
  for (const variantId of variantIds) {
    const managed = manageByVariant.get(variantId) ?? true
    const chosenBranch =
      candidateBranches.find((branchId) => {
        if (!managed) {
          return true
        }
        const stock = unitsByVariant.get(variantId)?.get(branchId) ?? 0
        return stock > 0
      }) ?? null
    chosenByVariant.set(variantId, chosenBranch)
    if (chosenBranch) {
      uniqueChosenBranches.add(chosenBranch)
    }
  }

  const branchEntries = await Promise.all(
    [...uniqueChosenBranches].map(async (branchId) => [
      branchId,
      await computeBranchDeliveryPromise(req.scope, branchId),
    ] as const)
  )
  const promiseByBranch = new Map<string, BranchDeliveryPromise | null>(
    branchEntries.map(([branchId, resEntry]) => [branchId, resEntry.promise])
  )
  const allCacheHit =
    branchEntries.length > 0 && branchEntries.every(([, r]) => r.cache_hit)

  const promises: Record<string, VariantPromiseEntry> = {}
  for (const variantId of variantIds) {
    const chosenBranch = chosenByVariant.get(variantId)
    if (!chosenBranch) {
      promises[variantId] = { available: false, reason: "out_of_stock" }
      continue
    }
    const promise = promiseByBranch.get(chosenBranch) ?? null
    if (!promise) {
      promises[variantId] = { available: false, reason: "no_slots" }
      continue
    }
    promises[variantId] = { available: true, ...promise }
  }

  res.json({
    deliverable: true,
    delivery_charge: deliveryCharge,
    cache_hit: allCacheHit,
    promises,
  })
}
