import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { slugifyHandle } from "../../../modules/brand"

export type ResolvedAttributePossibleValue = {
  id: string
  value: string
  handle: string
  icon: string | null
  rank: number
  metadata: Record<string, unknown> | null
}

export type ResolvedSellerAttribute = {
  id: string
  name: string
  handle: string
  description: string | null
  is_filterable: boolean
  ui_component: string
  metadata: Record<string, unknown> | null
  possible_values: ResolvedAttributePossibleValue[]
}

type RawAttributeRow = {
  id: string
  name: string
  handle: string
  description: string | null
  is_filterable: boolean
  ui_component: string
  metadata: Record<string, unknown> | null
  possible_values?: {
    id: string
    value: string
    rank: number
    metadata: Record<string, unknown> | null
  }[]
  product_categories?: { id: string }[]
}

export function normalizePossibleValueHandle(
  value: string,
  metadata?: Record<string, unknown> | null
): string {
  const metaHandle = metadata?.handle
  if (typeof metaHandle === "string" && metaHandle.trim()) {
    return metaHandle.trim().toLowerCase()
  }
  return slugifyHandle(value)
}

export function normalizePossibleValueIcon(
  metadata?: Record<string, unknown> | null
): string | null {
  const icon = metadata?.icon
  return typeof icon === "string" && icon.trim() ? icon.trim() : null
}

/**
 * Lists attributes accessible to `sellerId`:
 * - global admin attributes (not linked to any specific seller via `seller_attribute`)
 * - attributes explicitly linked to `sellerId` via `seller_attribute`
 * Attributes owned exclusively by another seller are excluded.
 */
export async function listAttributesForSeller(
  container: MedusaContainer,
  sellerId: string,
  options?: {
    onlyFilterable?: boolean
    handle?: string
    categoryIds?: string[]
  }
): Promise<ResolvedSellerAttribute[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const filters: Record<string, unknown> = {}
  if (options?.onlyFilterable) {
    filters.is_filterable = true
  }
  if (options?.handle) {
    filters.handle = options.handle.trim().toLowerCase()
  }

  const [{ data: rawAttrs }, { data: sellerAttrLinks }] = await Promise.all([
    query.graph({
      entity: "attribute",
      fields: [
        "id",
        "name",
        "handle",
        "description",
        "is_filterable",
        "ui_component",
        "metadata",
        "possible_values.id",
        "possible_values.value",
        "possible_values.rank",
        "possible_values.metadata",
        "product_categories.id",
      ],
      filters,
    }),
    query.graph({
      entity: "seller_attribute",
      fields: ["attribute_id", "seller_id"],
    }),
  ])

  const sellersByAttr = new Map<string, Set<string>>()
  for (const link of sellerAttrLinks as {
    attribute_id: string
    seller_id: string
  }[]) {
    const set = sellersByAttr.get(link.attribute_id) ?? new Set<string>()
    set.add(link.seller_id)
    sellersByAttr.set(link.attribute_id, set)
  }

  const categoryFilterSet = options?.categoryIds?.length
    ? new Set(options.categoryIds)
    : null

  const resolved: ResolvedSellerAttribute[] = []
  for (const attr of rawAttrs as RawAttributeRow[]) {
    const owners = sellersByAttr.get(attr.id)
    if (owners && owners.size > 0 && !owners.has(sellerId)) {
      continue
    }

    if (categoryFilterSet) {
      const linkedCats = attr.product_categories ?? []
      // Attributes with no category restriction apply globally; otherwise must overlap.
      if (
        linkedCats.length > 0 &&
        !linkedCats.some((c) => categoryFilterSet.has(c.id))
      ) {
        continue
      }
    }

    const possibleValues = [...(attr.possible_values ?? [])]
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.value.localeCompare(b.value))
      .map((pv) => ({
        id: pv.id,
        value: pv.value,
        handle: normalizePossibleValueHandle(pv.value, pv.metadata),
        icon: normalizePossibleValueIcon(pv.metadata),
        rank: pv.rank ?? 0,
        metadata: pv.metadata ?? null,
      }))

    resolved.push({
      id: attr.id,
      name: attr.name,
      handle: attr.handle,
      description: attr.description ?? null,
      is_filterable: Boolean(attr.is_filterable),
      ui_component: attr.ui_component,
      metadata: attr.metadata ?? null,
      possible_values: possibleValues,
    })
  }

  return resolved.sort((a, b) => a.name.localeCompare(b.name))
}
