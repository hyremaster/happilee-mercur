import { getOrdersListWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { OrderDTO } from "@medusajs/framework/types"
import {
  DEFAULT_STORE_ORDER_STATUSES,
  HttpTypes,
  MercurModules,
  resolveStoreFeatures,
  StoreFeatureKey,
  StoreOrderStatusType,
} from "@mercurjs/types"

import type DeliverySlotModuleService from "../../../modules/delivery-slot/service"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"

const SYSTEM_PAYMENT_PROVIDER_ID = "pp_system_default"

const ENRICHMENT_FIELDS = [
  "id",
  "status",
  "fulfillments.location_id",
  "shipping_methods.shipping_option_id",
  "shipping_methods.name",
  "items.quantity",
  "payment_collections.payment_sessions.provider_id",
  "payment_collections.payments.provider_id",
]

type StatusConfigEntry = {
  status: string
  display_name: string
  color: string
}

const IN_PROGRESS_STATUSES = new Set<string>([
  StoreOrderStatusType.CONFIRMED,
  StoreOrderStatusType.PREPARING,
  StoreOrderStatusType.READY_FOR_PICKUP,
  StoreOrderStatusType.OUT_FOR_DELIVERY,
])

const toStringArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .flatMap((v) => String(v).split(","))
      .map((s) => s.trim())
      .filter(Boolean)
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

const resolveEffectiveStoreStatus = (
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

const matchesStatusGroup = (
  effectiveStatus: string,
  orderStatus: string | undefined,
  group: string
): boolean => {
  switch (group) {
    case "pending":
      return (
        effectiveStatus === StoreOrderStatusType.ORDER_PLACED &&
        orderStatus !== "canceled"
      )
    case "in_progress":
      return (
        IN_PROGRESS_STATUSES.has(effectiveStatus) && orderStatus !== "canceled"
      )
    case "completed":
      return (
        effectiveStatus === StoreOrderStatusType.DELIVERED ||
        orderStatus === "completed"
      )
    case "canceled":
      return (
        effectiveStatus === StoreOrderStatusType.CANCELLED ||
        orderStatus === "canceled"
      )
    default:
      return true
  }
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

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.VendorOrderListResponse>
) => {
  const sellerId = req.seller_context?.seller_id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const profileService = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const rawFilters = { ...req.filterableFields } as Record<string, unknown>
  const requestedLocationIds = toStringArray(rawFilters.stock_location_id)
  const requestedStoreStatuses = toStringArray(rawFilters.store_status)
  const requestedStatusGroup =
    typeof rawFilters.status_group === "string" &&
    rawFilters.status_group !== "all"
      ? rawFilters.status_group
      : null

  delete rawFilters.stock_location_id
  delete rawFilters.store_status
  delete rawFilters.status_group

  // Allow searching `#113` as well as `113`.
  if (typeof rawFilters.q === "string") {
    const trimmed = rawFilters.q.trim()
    rawFilters.q = /^#\d+$/.test(trimmed) ? trimmed.slice(1) : trimmed
    if (!rawFilters.q) {
      delete rawFilters.q
    }
  }

  // Resolve store profile, custom order status config, and feature flags.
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

  let candidateIds: string[] | null = Array.isArray(rawFilters.id)
    ? (rawFilters.id as string[])
    : typeof rawFilters.id === "string"
      ? [rawFilters.id]
      : null

  const emptyResponse = () =>
    res.json({
      orders: [],
      count: 0,
      offset: req.queryConfig.pagination?.skip ?? 0,
      limit: req.queryConfig.pagination?.take ?? 50,
    })

  // Apply stock_location_id filter by intersecting seller's order pool.
  if (requestedLocationIds.length > 0 && candidateIds !== null) {
    if (candidateIds.length === 0) {
      return emptyResponse()
    }

    const locationIdSet = new Set(requestedLocationIds)

    const [{ data: locRows }, { data: candidateOrders }] = await Promise.all([
      query.graph({
        entity: "stock_location",
        fields: ["id", "fulfillment_sets.service_zones.shipping_options.id"],
        filters: { id: requestedLocationIds },
      }),
      query.graph({
        entity: "order",
        fields: [
          "id",
          "fulfillments.location_id",
          "shipping_methods.shipping_option_id",
        ],
        filters: { id: candidateIds },
      }),
    ])

    const matchingOptionIds = new Set<string>()
    for (const loc of locRows as Array<{
      fulfillment_sets?: Array<{
        service_zones?: Array<{
          shipping_options?: Array<{ id?: string }>
        }>
      }>
    }>) {
      for (const fs of loc.fulfillment_sets ?? []) {
        for (const sz of fs.service_zones ?? []) {
          for (const so of sz.shipping_options ?? []) {
            if (so?.id) matchingOptionIds.add(so.id)
          }
        }
      }
    }

    let bookedMatchOrderIds = new Set<string>()
    try {
      const slotService = req.scope.resolve<DeliverySlotModuleService>(
        MercurModules.DELIVERY_SLOT
      )
      const bookings = await slotService.listSlotBookings({
        order_id: candidateIds,
        stock_location_id: requestedLocationIds,
      })
      bookedMatchOrderIds = new Set(bookings.map((b) => b.order_id))
    } catch {
      // Delivery slot module optional.
    }

    const matchedIds: string[] = []
    for (const ord of candidateOrders as Array<{
      id: string
      fulfillments?: Array<{ location_id?: string | null }>
      shipping_methods?: Array<{ shipping_option_id?: string | null }>
    }>) {
      const fulfillmentMatch = (ord.fulfillments ?? []).some(
        (f) => f?.location_id && locationIdSet.has(f.location_id)
      )
      const optionMatch = (ord.shipping_methods ?? []).some(
        (m) => m?.shipping_option_id && matchingOptionIds.has(m.shipping_option_id)
      )
      if (fulfillmentMatch || optionMatch || bookedMatchOrderIds.has(ord.id)) {
        matchedIds.push(ord.id)
      }
    }

    candidateIds = matchedIds
    if (candidateIds.length === 0) {
      return emptyResponse()
    }
    rawFilters.id = candidateIds
  }

  // Apply store_status and/or status_group filter.
  if (
    (requestedStoreStatuses.length > 0 || requestedStatusGroup) &&
    candidateIds !== null
  ) {
    if (candidateIds.length === 0) {
      return emptyResponse()
    }

    const [{ data: statusOrders }, extensions] = await Promise.all([
      query.graph({
        entity: "order",
        fields: ["id", "status"],
        filters: { id: candidateIds },
      }),
      profileService.listOrderExtensions({ order_id: candidateIds }),
    ])

    const extMap = new Map<string, string>(
      extensions.map((e) => [e.order_id, e.current_status])
    )
    const statusSet = new Set(requestedStoreStatuses)

    const matchedIds: string[] = []
    for (const ord of statusOrders as Array<{ id: string; status?: string }>) {
      const effective = resolveEffectiveStoreStatus(
        ord.status,
        extMap.get(ord.id)
      )
      if (statusSet.size > 0 && !statusSet.has(effective)) {
        continue
      }
      if (
        requestedStatusGroup &&
        !matchesStatusGroup(effective, ord.status, requestedStatusGroup)
      ) {
        continue
      }
      matchedIds.push(ord.id)
    }

    candidateIds = matchedIds
    if (candidateIds.length === 0) {
      return emptyResponse()
    }
    rawFilters.id = candidateIds
  }

  const variables = {
    filters: {
      ...rawFilters,
      is_draft_order: false,
    },
    ...req.queryConfig.pagination,
  }

  const requestedFields = Array.from(
    new Set([...(req.queryConfig.fields ?? []), ...ENRICHMENT_FIELDS])
  )

  const workflow = getOrdersListWorkflow(req.scope)
  const { result } = await workflow.run({
    input: {
      fields: requestedFields,
      variables,
    },
  })

  const { rows, metadata } = result as {
    rows: OrderDTO[]
    metadata: any
  }

  if (!rows.length) {
    return res.json({
      orders: [],
      count: metadata.count,
      offset: metadata.skip,
      limit: metadata.take,
    })
  }

  // Bulk-enrich only the paginated page rows (zero N+1 queries).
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
        const slotService = req.scope.resolve<DeliverySlotModuleService>(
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

  const enrichedOrders = (rows as unknown as Array<Record<string, unknown>>).map(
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
  )

  res.json({
    orders:
      enrichedOrders as unknown as HttpTypes.VendorOrderListResponse["orders"],
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  })
}
