import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { IInventoryService } from "@medusajs/framework/types"
import { MercurModules } from "@mercurjs/types"

import {
  DEFAULT_SLOT_TIMEZONE,
  DeliverySlotModuleService,
  parseSlotKey,
} from "../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { branchDistanceKm, listBranchRoutingStates, type BranchSkipReason } from "./branch-coverage"
import { evaluateDeliveryAreas, NativeDeliveryAreaRow } from "./delivery-area-matcher"
import { loadOrderForBranch, remainingLines, resolveOrderBranchId } from "./order-branch"
import { resolveOrderFulfillmentType, type OrderFulfillmentType } from "./order-fulfillment-type"
import { resolveCustomerCoordinates } from "./pincode-centroids"
import { branchKey, listBranchUnavailable } from "../../../modules/variant-availability/utils/branch-availability"

export type BranchOptionLine = { line_item_id: string; title: string; needed: number; available: number }

export type OrderBranchOption = {
  id: string
  name: string
  current: boolean
  skipped: BranchSkipReason | null
  distance_km: number | null
  covers_address: boolean | null
  lines: BranchOptionLine[]
  all_in_stock: boolean
  /** Room in the order's booked slot at this branch; null when the order has no slot booking. */
  slot: { start_time: string | null; remaining: number | null; has_room: boolean } | null
}

export type OrderBranchOptions = {
  current_location_id: string | null
  fulfillment_type: OrderFulfillmentType | null
  has_fulfillment: boolean
  options: OrderBranchOption[]
}

const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : v
  return typeof n === "number" && Number.isFinite(n) ? n : undefined
}

/**
 * Every branch of the seller, with whether it has the order's remaining items,
 * delivers to its address, and has room in its booked slot.
 */
export async function computeOrderBranchOptions(
  container: MedusaContainer,
  sellerId: string,
  orderId: string
): Promise<OrderBranchOptions> {
  const loaded = await loadOrderForBranch(container, orderId)
  if (!loaded) {
    return { current_location_id: null, fulfillment_type: null, has_fulfillment: false, options: [] }
  }
  const { order, lines, activeFulfillments } = loaded
  const [currentId, fulfillmentType, branches] = await Promise.all([
    resolveOrderBranchId(container, orderId, order),
    resolveOrderFulfillmentType(container, orderId),
    listBranchRoutingStates(container, sellerId),
  ])
  const left = remainingLines(lines)
  const itemIds = [...new Set(left.flatMap((l) => l.inventory_item_ids))]
  const branchIds = branches.map((b) => b.id)

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)
  const profile = container.resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)

  const [{ data: levels }, reservations, areaRows] = await Promise.all([
    itemIds.length && branchIds.length
      ? query.graph({
          entity: "inventory_level",
          fields: ["inventory_item_id", "location_id", "stocked_quantity", "reserved_quantity"],
          filters: { inventory_item_id: itemIds, location_id: branchIds },
        })
      : Promise.resolve({ data: [] as unknown[] }),
    left.length
      ? inventory.listReservationItems({ line_item_id: left.map((l) => l.id) }, { take: null })
      : Promise.resolve([]),
    profile.listStoreDeliveryAreas({ seller_id: sellerId }, { take: null }),
  ])

  // Stock free for this order at a branch: on the shelf, minus what others hold,
  // plus what this order already holds there.
  const own = new Map<string, number>()
  for (const r of reservations) {
    const key = `${r.inventory_item_id}:${r.location_id}`
    own.set(key, (own.get(key) ?? 0) + Number(r.quantity))
  }
  const free = new Map<string, number>()
  for (const l of levels as Array<{ inventory_item_id: string; location_id: string; stocked_quantity: number; reserved_quantity: number }>) {
    const key = `${l.inventory_item_id}:${l.location_id}`
    free.set(key, Number(l.stocked_quantity) - Number(l.reserved_quantity) + (own.get(key) ?? 0))
  }

  const address = order.shipping_address
  const location = {
    postal_code: address?.postal_code ?? undefined,
    latitude: num(address?.metadata?.latitude),
    longitude: num(address?.metadata?.longitude),
  }
  const resolved = resolveCustomerCoordinates(location)
  const point =
    resolved.latitude !== undefined && resolved.longitude !== undefined
      ? { latitude: resolved.latitude, longitude: resolved.longitude }
      : null
  const areas = (areaRows as unknown as NativeDeliveryAreaRow[]).filter((a) => a.is_active !== false)

  let booking: { slot_key: string; promise_type: string } | null = null
  let slots: DeliverySlotModuleService | null = null
  try {
    slots = container.resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)
    const [b] = await slots.listSlotBookings({ order_id: orderId })
    booking = b ? { slot_key: b.slot_key, promise_type: String(b.promise_type) } : null
  } catch {
    slots = null
  }
  const parsed = booking ? parseSlotKey(booking.slot_key) : null

  // Items the store switched off at a branch can't come from there.
  const switchedOff = await listBranchUnavailable(
    container,
    left.map((l) => l.variant_id).filter((id): id is string => !!id),
    branchIds
  )

  const options = await Promise.all(
    branches.map(async (b): Promise<OrderBranchOption> => {
      const optionLines = left.map((l) => {
        const counts = l.inventory_item_ids.map((id) => free.get(`${id}:${b.id}`) ?? 0)
        const off = !!l.variant_id && switchedOff.has(branchKey(l.variant_id, b.id))
        return {
          line_item_id: l.id,
          title: l.title,
          needed: l.remaining,
          // Items that don't track stock are always available, unless switched off here.
          available: off ? 0 : counts.length ? Math.max(0, Math.min(...counts)) : l.remaining,
        }
      })
      // Areas not tied to a branch count for every branch.
      const branchAreas = areas.filter((a) => !a.stock_location_id || a.stock_location_id === b.id)
      // Stores without delivery areas don't limit where a branch delivers.
      const covers =
        fulfillmentType === "pickup" || !areas.length
          ? null
          : evaluateDeliveryAreas(branchAreas, location).some((r) => r.is_deliverable)
      let slot: OrderBranchOption["slot"] = null
      if (parsed && slots) {
        if (parsed.is_within_12h) {
          slot = { start_time: null, remaining: null, has_room: true }
        } else {
          const day = await slots.resolveDaySlots({
            stock_location_id: b.id,
            date: parsed.date,
            now: new Date(),
            timezone: DEFAULT_SLOT_TIMEZONE,
          })
          const match = day.slots.find((s) => s.start_time === parsed.start_time)
          const isCurrent = b.id === parsed.stock_location_id
          slot = match
            ? { start_time: match.start_time, remaining: match.remaining, has_room: isCurrent || match.remaining > 0 }
            : { start_time: parsed.start_time, remaining: null, has_room: isCurrent }
        }
      }
      return {
        id: b.id,
        name: b.name,
        current: b.id === currentId,
        skipped: b.skipped,
        distance_km: branchDistanceKm(b, point),
        covers_address: covers,
        lines: optionLines,
        all_in_stock: optionLines.every((l) => l.available >= l.needed),
        slot,
      }
    })
  )

  return {
    current_location_id: currentId,
    fulfillment_type: fulfillmentType,
    has_fulfillment: activeFulfillments.length > 0,
    options: options.sort((a, z) => Number(z.current) - Number(a.current) || (a.distance_km ?? 999) - (z.distance_km ?? 999)),
  }
}
