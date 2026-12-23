import { getOrdersListWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { OrderDTO } from "@medusajs/framework/types"
import {
  HttpTypes,
  MercurModules,
  StoreOrderStatusType,
} from "@mercurjs/types"

import type DeliverySlotModuleService from "../../../modules/delivery-slot/service"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import {
  ENRICHMENT_FIELDS,
  enrichVendorOrders,
  loadStoreOrderSettings,
  resolveEffectiveStoreStatus,
} from "./enrich-vendor-orders"
import { toCompactOrder } from "./query-config"
import { listStoreOrderIds, pageOrderIds } from "./order-pool"
import { allowedLocationIds, listReadableOrderIds } from "../../utils/vendor-access/branch-scope"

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
    case "history":
      return (
        matchesStatusGroup(effectiveStatus, orderStatus, "completed") ||
        matchesStatusGroup(effectiveStatus, orderStatus, "canceled")
      )
    default:
      return true
  }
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

  delete rawFilters.seller_id
  const requestedIds: string[] | null = Array.isArray(rawFilters.id)
    ? (rawFilters.id as string[])
    : typeof rawFilters.id === "string"
      ? [rawFilters.id]
      : null

  const pagination = req.queryConfig.pagination ?? {}
  const skip = pagination.skip ?? 0
  const take = pagination.take ?? 50
  const orderBy = (pagination.order ?? {}) as Record<string, string>
  const orderKeys = Object.keys(orderBy)
  const sortsByCreated =
    orderKeys.length === 0 || (orderKeys.length === 1 && orderKeys[0] === "created_at")

  // Fast path: page in the database when only branch, status and paging are asked for.
  const otherFilters = Object.keys(rawFilters).filter((key) => key !== "id")
  if (sellerId && !requestedIds && otherFilters.length === 0 && sortsByCreated) {
    const allowed = allowedLocationIds(req)
    const readableIds = allowed
      ? Array.from(await listReadableOrderIds(req.scope, sellerId, allowed))
      : null
    const page = await pageOrderIds(
      req.scope,
      {
        sellerId,
        readableIds,
        locationIds: requestedLocationIds,
        statuses: requestedStoreStatuses,
        statusGroup: requestedStatusGroup,
      },
      {
        skip,
        take,
        direction: String(orderBy.created_at ?? "DESC").toUpperCase() === "ASC" ? "asc" : "desc",
      }
    )
    if (!page.ids.length) {
      return res.json({ orders: [], count: page.count, offset: skip, limit: take })
    }
    const fields = Array.from(new Set([...(req.queryConfig.fields ?? []), ...ENRICHMENT_FIELDS]))
    const { result } = await getOrdersListWorkflow(req.scope).run({
      input: {
        fields,
        variables: { filters: { id: page.ids }, skip: 0, take: page.ids.length },
      },
    })
    const fetched = (Array.isArray(result) ? result : (result as { rows: OrderDTO[] }).rows) as OrderDTO[]
    const byId = new Map(fetched.map((order) => [order.id, order]))
    const rows = page.ids.map((id) => byId.get(id)).filter((order): order is OrderDTO => !!order)
    const enriched = await enrichVendorOrders(
      req.scope,
      rows,
      await loadStoreOrderSettings(req.scope, sellerId)
    )
    const compactView =
      (req as AuthenticatedMedusaRequest & { orderListView?: "compact" }).orderListView === "compact"
    return res.json({
      orders: (compactView
        ? enriched.map((order) => toCompactOrder(order as unknown as Parameters<typeof toCompactOrder>[0]))
        : enriched) as unknown as HttpTypes.VendorOrderListResponse["orders"],
      count: page.count,
      offset: skip,
      limit: take,
    })
  }

  // Other filters: start from the store's orders and narrow down.
  let candidateIds: string[] | null = sellerId ? await listStoreOrderIds(req.scope, sellerId) : null
  if (candidateIds && requestedIds) {
    const wanted = new Set(requestedIds)
    candidateIds = candidateIds.filter((id) => wanted.has(id))
  }
  if (candidateIds) {
    if (!candidateIds.length) {
      return res.json({ orders: [], count: 0, offset: skip, limit: take })
    }
    rawFilters.id = candidateIds
  }

  const emptyResponse = () =>
    res.json({
      orders: [],
      count: 0,
      offset: req.queryConfig.pagination?.skip ?? 0,
      limit: req.queryConfig.pagination?.take ?? 50,
    })

  // Branch-limited members only see orders at their branches, plus orders
  // moved away from them.
  const allowedLocations = allowedLocationIds(req)
  if (allowedLocations && sellerId) {
    const readable = await listReadableOrderIds(req.scope, sellerId, allowedLocations)
    candidateIds = (candidateIds ?? Array.from(readable)).filter((id) => readable.has(id))
    if (candidateIds.length === 0) {
      return emptyResponse()
    }
    rawFilters.id = candidateIds
  }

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

    const branchExtensions = await req.scope
      .resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
      .listOrderExtensions(
        { order_id: candidateIds, fulfilment_location_id: requestedLocationIds },
        { select: ["order_id"], take: null }
      )
    const movedMatchOrderIds = new Set(branchExtensions.map((e) => e.order_id))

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
      if (fulfillmentMatch || optionMatch || bookedMatchOrderIds.has(ord.id) || movedMatchOrderIds.has(ord.id)) {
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

  const enrichedOrders = await enrichVendorOrders(
    req.scope,
    rows,
    await loadStoreOrderSettings(req.scope, sellerId)
  )

  const compact = (req as AuthenticatedMedusaRequest & { orderListView?: "compact" }).orderListView === "compact"
  res.json({
    orders: (compact
      ? enrichedOrders.map((order) => toCompactOrder(order as unknown as Parameters<typeof toCompactOrder>[0]))
      : enrichedOrders) as unknown as HttpTypes.VendorOrderListResponse["orders"],
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  })
}
