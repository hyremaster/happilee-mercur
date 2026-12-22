import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"

/**
 * Branch isolation: a member with `location_access = "selected"` only sees and
 * changes data of their branches (stock locations). `null` = all branches.
 */
export const allowedLocationIds = (req: AuthenticatedMedusaRequest): string[] | null =>
  req.seller_context?.allowed_location_ids ?? null

type OrderBranches = { current: string | null; past: string[] }

/** The branch an order is at now, and branches it was moved away from. */
export async function getOrderBranches(
  container: MedusaContainer,
  sellerId: string,
  orderId: string
): Promise<OrderBranches> {
  const profile = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [extension] = await profile.listOrderExtensions(
    { order_id: orderId, seller_id: sellerId },
    { take: 1 }
  )
  const events = await profile.listStoreOrderStatusEvents(
    { order_id: orderId, seller_id: sellerId },
    { take: null }
  )
  return {
    current: extension?.fulfilment_location_id ?? null,
    past: pastBranches(events),
  }
}

const pastBranches = (events: { metadata?: Record<string, unknown> | null }[]) =>
  events
    .map((event) => event.metadata)
    .filter((metadata) => metadata?.kind === "branch_move")
    .map((metadata) => metadata?.from_location_id)
    .filter((id): id is string => typeof id === "string")

/**
 * Orders a branch-limited member may open: at one of their branches now, or
 * moved away from one of them (read-only there).
 */
export async function listReadableOrderIds(
  container: MedusaContainer,
  sellerId: string,
  allowed: string[]
): Promise<Set<string>> {
  const profile = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [current, events] = await Promise.all([
    profile.listOrderExtensions(
      { seller_id: sellerId, fulfilment_location_id: allowed },
      { select: ["order_id"], take: null }
    ),
    profile.listStoreOrderStatusEvents({ seller_id: sellerId }, { take: null }),
  ])
  const ids = new Set(current.map((extension) => extension.order_id))
  const allowedSet = new Set(allowed)
  for (const event of events) {
    const metadata = event.metadata as Record<string, unknown> | null
    if (
      metadata?.kind === "branch_move" &&
      typeof metadata.from_location_id === "string" &&
      allowedSet.has(metadata.from_location_id)
    ) {
      ids.add(event.order_id)
    }
  }
  return ids
}

/** The order a return or payment belongs to. */
export async function resolveOrderId(
  container: MedusaContainer,
  kind: "order" | "return" | "payment",
  id: string
): Promise<string | null> {
  if (kind === "order") {
    return id
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  if (kind === "return") {
    const { data } = await query.graph({ entity: "return", fields: ["order_id"], filters: { id } })
    return (data[0] as { order_id?: string } | undefined)?.order_id ?? null
  }
  const { data: payments } = await query.graph({
    entity: "payment",
    fields: ["payment_collection_id"],
    filters: { id },
  })
  const collectionId = (payments[0] as { payment_collection_id?: string } | undefined)
    ?.payment_collection_id
  if (!collectionId) {
    return null
  }
  const { data: links } = await query.graph({
    entity: "order_payment_collection",
    fields: ["order_id"],
    filters: { payment_collection_id: collectionId },
  })
  return (links[0] as { order_id?: string } | undefined)?.order_id ?? null
}

const LOCATION_KEYS = new Set(["location_id", "stock_location_id", "to_location_id"])
const LOCATION_LIST_KEYS = new Set(["location_ids", "stock_location_ids"])

/** Every branch id a request body names. */
export function locationIdsInBody(body: unknown): string[] {
  const found: string[] = []
  const walk = (value: unknown, depth: number) => {
    if (depth > 8 || value === null || typeof value !== "object") {
      return
    }
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, depth + 1))
      return
    }
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (LOCATION_KEYS.has(key) && typeof child === "string") {
        found.push(child)
      } else if (LOCATION_LIST_KEYS.has(key) && Array.isArray(child)) {
        child.forEach((item) => typeof item === "string" && found.push(item))
      } else {
        walk(child, depth + 1)
      }
    }
  }
  walk(body, 0)
  return found
}

const isOtherBranch = (value: unknown, allowed: Set<string>): boolean => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false
  }
  const record = value as Record<string, unknown>
  for (const key of ["location_id", "stock_location_id"]) {
    if (typeof record[key] === "string" && !allowed.has(record[key] as string)) {
      return true
    }
  }
  return typeof record.id === "string" && record.id.startsWith("sloc_") && !allowed.has(record.id)
}

/** Drops other branches' rows (stock levels, locations, bookings) from a response. */
export function scrubOtherBranches<T>(payload: T, allowed: string[]): T {
  const allowedSet = new Set(allowed)
  const walk = (value: unknown, depth: number): unknown => {
    if (depth > 12 || value === null || typeof value !== "object") {
      return value
    }
    if (value instanceof Date) {
      return value
    }
    // Quantities (BigNumber) and records: filter what they serialise to, as res.json would.
    const { toJSON } = value as { toJSON?: unknown }
    if (typeof toJSON === "function") {
      return walk(toJSON.call(value), depth + 1)
    }
    if (Array.isArray(value)) {
      return value
        .filter((item) => !isOtherBranch(item, allowedSet))
        .map((item) => walk(item, depth + 1))
    }
    const out: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[key] = walk(child, depth + 1)
    }
    return out
  }
  return walk(payload, 0) as T
}

/** Wraps res.json so a branch-limited member never receives other branches' rows. */
export function scrubResponseForBranches(res: MedusaResponse, allowed: string[]) {
  const original = res.json.bind(res)
  res.json = ((body: unknown) => original(scrubOtherBranches(body, allowed))) as typeof res.json
}
