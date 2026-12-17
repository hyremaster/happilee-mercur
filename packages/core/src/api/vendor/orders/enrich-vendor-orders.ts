import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  DEFAULT_STORE_ORDER_STATUSES,
  MercurModules,
  resolveStoreFeatures,
  StoreFeatureKey,
  StoreOrderStatusType,
} from "@mercurjs/types"

import type DeliverySlotModuleService from "../../../modules/delivery-slot/service"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"

/**
 * Store-specific fields the vendor orders list and order page add to an order:
 * branch, delivery or pickup, store status, payment mode, item count and the
 * delivery slot. Shared so both pages show the same values.
 */

const SYSTEM_PAYMENT_PROVIDER_ID = "pp_system_default"

/** Order fields the enrichment reads; add them to the query's fields. */
export const ENRICHMENT_FIELDS = [
  "id",
  "status",
  "fulfillments.location_id",
  "shipping_methods.shipping_option_id",
  "shipping_methods.name",
  "items.quantity",
  "payment_collections.payment_sessions.provider_id",
  "payment_collections.payments.provider_id",
]

export type StatusConfigEntry = {
  status: string
  display_name: string
  color: string
}

export type StoreOrderSettings = {
  deliverySlotsEnabled: boolean
  statusConfigMap: Map<string, StatusConfigEntry>
}

export const resolveEffectiveStoreStatus = (
  orderStatus: string | undefined,
  extensionStatus: string | undefined
): string => {
  if (orderStatus === "canceled") {
    return StoreOrderStatusType.CANCELLED
  }
  if (extensionStatus) {
    return extensionStatus
  }
  if (orderStatus === "completed") {
    return StoreOrderStatusType.DELIVERED
  }
  return StoreOrderStatusType.ORDER_PLACED
}

const detectPaymentMode = (order: Record<string, unknown>): "cod" | "online" | null => {
  const collections = Array.isArray(order.payment_collections)
    ? (order.payment_collections as Array<{
        payment_sessions?: Array<{ provider_id?: string | null }>
        payments?: Array<{ provider_id?: string | null }>
      }>)
    : []

  const providerIds: string[] = []
  for (const col of collections) {
    for (const p of col.payments ?? []) {
      if (p?.provider_id) providerIds.push(p.provider_id)
    }
    for (const ps of col.payment_sessions ?? []) {
      if (ps?.provider_id) providerIds.push(ps.provider_id)
    }
  }

  if (!providerIds.length) {
    return null
  }
  if (providerIds.some((id) => id !== SYSTEM_PAYMENT_PROVIDER_ID)) {
    return "online"
  }
  return "cod"
}

/** The store's order statuses and whether delivery slots are on. */
export async function loadStoreOrderSettings(
  scope: MedusaContainer,
  sellerId: string | undefined
): Promise<StoreOrderSettings> {
  const profileService = scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  let deliverySlotsEnabled = false
  const statusConfigMap = new Map<string, StatusConfigEntry>(
    DEFAULT_STORE_ORDER_STATUSES.map((s) => [
      s.status,
      { status: s.status, display_name: s.display_name, color: s.color },
    ])
  )

  if (sellerId) {
    const [profile] = await profileService.listStoreProfiles({
      seller_id: sellerId,
    })
    if (profile) {
      const resolved = resolveStoreFeatures(
        profile.industry,
        profile.feature_overrides
      )
      deliverySlotsEnabled = Boolean(
        resolved.features[StoreFeatureKey.DELIVERY_SLOTS]
      )
      const configuredStatuses = await profileService.listStoreOrderStatuses({
        store_profile_id: profile.id,
      })
      for (const s of configuredStatuses) {
        statusConfigMap.set(s.status, {
          status: s.status,
          display_name: s.display_name,
          color: s.color || "#71717A",
        })
      }
    }
  }

  return { deliverySlotsEnabled, statusConfigMap }
}

/**
 * Adds `stock_location`, `fulfillment_type`, `store_status`, `payment_mode`,
 * `item_count` and, when slots are on, `delivery_slot` to each order. Loads
 * everything for the whole page at once (no query per order).
 */
export async function enrichVendorOrders<T extends { id: string }>(
  scope: MedusaContainer,
  rows: T[],
  settings: StoreOrderSettings
): Promise<Array<T & Record<string, unknown>>> {
  if (!rows.length) {
    return []
  }
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const profileService = scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const { deliverySlotsEnabled, statusConfigMap } = settings
  const pageOrderIds = rows.map((r) => r.id)
  const shippingOptionIds = new Set<string>()
  const directLocationIds = new Set<string>()

  for (const row of rows as unknown as Array<Record<string, unknown>>) {
    const fulfillments = Array.isArray(row.fulfillments)
      ? (row.fulfillments as Array<{ location_id?: string | null }>)
      : []
    for (const f of fulfillments) {
      if (f?.location_id) directLocationIds.add(f.location_id)
    }
    const methods = Array.isArray(row.shipping_methods)
      ? (row.shipping_methods as Array<{ shipping_option_id?: string | null }>)
      : []
    for (const m of methods) {
      if (m?.shipping_option_id) shippingOptionIds.add(m.shipping_option_id)
    }
  }

  const [extensions, slotBookings, shippingOptionsRes] = await Promise.all([
    profileService.listOrderExtensions({ order_id: pageOrderIds }),
    (async () => {
      try {
        const slotService = scope.resolve<DeliverySlotModuleService>(
          MercurModules.DELIVERY_SLOT
        )
        return await slotService.listSlotBookings({ order_id: pageOrderIds })
      } catch {
        return []
      }
    })(),
    shippingOptionIds.size > 0
      ? query.graph({
          entity: "shipping_option",
          fields: [
            "id",
            "service_zone.fulfillment_set.type",
            "service_zone.fulfillment_set.location.id",
            "service_zone.fulfillment_set.location.name",
          ],
          filters: { id: Array.from(shippingOptionIds) },
        })
      : Promise.resolve({ data: [] }),
  ])

  const extensionByOrder = new Map<string, string>(
    extensions.map((e) => [e.order_id, e.current_status])
  )
  // The branch an order was routed to at checkout, or moved to later.
  const branchByOrder = new Map<string, string>()
  for (const e of extensions) {
    if (e.fulfilment_location_id) {
      branchByOrder.set(e.order_id, e.fulfilment_location_id)
      directLocationIds.add(e.fulfilment_location_id)
    }
  }

  const bookingByOrder = new Map<
    string,
    {
      slot_key: string
      stock_location_id: string
      starts_at: Date | string
      ends_at: Date | string
      promise_type: string
      status: string
    }
  >()
  for (const b of slotBookings) {
    bookingByOrder.set(b.order_id, b)
    if (b.stock_location_id) {
      directLocationIds.add(b.stock_location_id)
    }
  }

  const optionMetaMap = new Map<
    string,
    {
      location: { id: string; name: string } | null
      fulfillmentType: "pickup" | "delivery" | null
    }
  >()

  for (const so of shippingOptionsRes.data as Array<{
    id: string
    service_zone?: {
      fulfillment_set?: {
        type?: string | null
        location?: { id?: string; name?: string } | null
      } | null
    } | null
  }>) {
    const fs = so.service_zone?.fulfillment_set
    const loc =
      fs?.location?.id && fs?.location?.name
        ? { id: fs.location.id, name: fs.location.name }
        : null
    const fsType = fs?.type
    const fulfillmentType: "pickup" | "delivery" | null =
      fsType === "pickup"
        ? "pickup"
        : fsType === "shipping" || fsType === "delivery"
          ? "delivery"
          : null
    optionMetaMap.set(so.id, { location: loc, fulfillmentType })
  }

  const locationById = new Map<string, { id: string; name: string }>()
  for (const meta of optionMetaMap.values()) {
    if (meta.location) {
      locationById.set(meta.location.id, meta.location)
    }
  }

  const missingLocationIds = Array.from(directLocationIds).filter(
    (id) => !locationById.has(id)
  )
  if (missingLocationIds.length > 0) {
    const { data: locRows } = await query.graph({
      entity: "stock_location",
      fields: ["id", "name"],
      filters: { id: missingLocationIds },
    })
    for (const loc of locRows as Array<{ id: string; name: string }>) {
      if (loc?.id && loc?.name) {
        locationById.set(loc.id, { id: loc.id, name: loc.name })
      }
    }
  }

  return (rows as unknown as Array<Record<string, unknown>>).map(
    (row) => {
      const orderId = String(row.id)
      const fulfillments = Array.isArray(row.fulfillments)
        ? (row.fulfillments as Array<{ location_id?: string | null }>)
        : []
      const methods = Array.isArray(row.shipping_methods)
        ? (row.shipping_methods as Array<{
            shipping_option_id?: string | null
            name?: string | null
          }>)
        : []
      const items = Array.isArray(row.items)
        ? (row.items as Array<{ quantity?: number | null }>)
        : []

      const booking = bookingByOrder.get(orderId)

      let stockLocation: { id: string; name: string } | null = null
      let fulfillmentType: "pickup" | "delivery" | null = null

      const firstFulfillmentLocId = fulfillments.find((f) => f?.location_id)
        ?.location_id
      if (firstFulfillmentLocId && locationById.has(firstFulfillmentLocId)) {
        stockLocation = locationById.get(firstFulfillmentLocId)!
      }
      const branchId = branchByOrder.get(orderId)
      if (!stockLocation && branchId && locationById.has(branchId)) {
        stockLocation = locationById.get(branchId)!
      }

      for (const m of methods) {
        const meta = m?.shipping_option_id
          ? optionMetaMap.get(m.shipping_option_id)
          : undefined
        if (!stockLocation && meta?.location) {
          stockLocation = meta.location
        }
        if (!fulfillmentType && meta?.fulfillmentType) {
          fulfillmentType = meta.fulfillmentType
        }
        if (!fulfillmentType && typeof m?.name === "string") {
          if (/pick\s*-?\s*up/i.test(m.name)) {
            fulfillmentType = "pickup"
          } else {
            fulfillmentType = "delivery"
          }
        }
      }

      if (
        !stockLocation &&
        booking?.stock_location_id &&
        locationById.has(booking.stock_location_id)
      ) {
        stockLocation = locationById.get(booking.stock_location_id)!
      }

      const effectiveStatus = resolveEffectiveStoreStatus(
        typeof row.status === "string" ? row.status : undefined,
        extensionByOrder.get(orderId)
      )
      const statusMeta = statusConfigMap.get(effectiveStatus) ?? {
        status: effectiveStatus,
        display_name: effectiveStatus.replace(/_/g, " "),
        color: "#71717A",
      }

      const itemCount = items.reduce(
        (sum, item) => sum + (typeof item?.quantity === "number" ? item.quantity : 1),
        0
      )

      const deliverySlot =
        deliverySlotsEnabled && booking
          ? {
              slot_key: booking.slot_key,
              starts_at: booking.starts_at,
              ends_at: booking.ends_at,
              promise_type: booking.promise_type,
              status: booking.status,
            }
          : null

      return {
        ...row,
        stock_location: stockLocation,
        fulfillment_type: fulfillmentType,
        store_status: statusMeta,
        payment_mode: detectPaymentMode(row),
        item_count: itemCount,
        ...(deliverySlotsEnabled ? { delivery_slot: deliverySlot } : {}),
      }
    }
  ) as unknown as Array<T & Record<string, unknown>>
}
