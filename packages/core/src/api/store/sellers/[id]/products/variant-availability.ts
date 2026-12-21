import { IInventoryService, RemoteQueryFunction } from "@medusajs/framework/types"
import {
  getTotalVariantAvailability,
  getVariantAvailability,
} from "@medusajs/framework/utils"

import {
  isVariantAvailable,
  VariantAvailabilityState,
} from "../../../../../modules/variant-availability/utils/is-variant-available"
import { MedusaContainer } from "@medusajs/framework/types"
import { listVariantsOffAtBranch } from "../../../../../modules/variant-availability/utils/branch-availability"

/** At or below this many units left, the storefront shows "only N left". */
export const LOW_STOCK_THRESHOLD = 3

export type StockAvailability =
  | { state: "in_stock" }
  | { state: "low_stock"; quantity: number }
  | { state: "out_of_stock" }

type ListedVariant = {
  id: string
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  variant_availability?: (VariantAvailabilityState & Record<string, unknown>) | null
  availability?: StockAvailability
}

/** The state shown for a number of units left; exact counts only in the low band. */
export function toStockAvailability(quantity: number | null): StockAvailability {
  if (quantity === null || quantity > LOW_STOCK_THRESHOLD) {
    return { state: "in_stock" }
  }
  return quantity <= 0 ? { state: "out_of_stock" } : { state: "low_stock", quantity }
}

/**
 * Units a shopper can buy at one branch: stocked minus reserved, per linked
 * inventory item, divided by how many of it one unit needs. A variant with no
 * level there has none; one with no inventory item linked gets null.
 */
async function availableAtLocation(
  query: Omit<RemoteQueryFunction, symbol>,
  inventory: IInventoryService,
  variantIds: string[],
  locationId: string
): Promise<Map<string, number | null>> {
  const { data } = await query.graph({
    entity: "variant",
    fields: ["id", "inventory_items.inventory_item_id", "inventory_items.required_quantity"],
    filters: { id: variantIds },
  })
  const variants = data as unknown as {
    id: string
    inventory_items?: { inventory_item_id: string; required_quantity?: number | null }[]
  }[]
  const itemIds = [...new Set(variants.flatMap((v) => (v.inventory_items ?? []).map((i) => i.inventory_item_id)))]
  const levels = itemIds.length
    ? await inventory.listInventoryLevels({ inventory_item_id: itemIds, location_id: locationId })
    : []
  const freeByItem = new Map(
    levels.map((l) => [l.inventory_item_id, Number(l.stocked_quantity) - Number(l.reserved_quantity)])
  )

  return new Map(
    variants.map((variant) => {
      const items = variant.inventory_items ?? []
      if (!items.length) {
        return [variant.id, null]
      }
      const units = Math.min(
        ...items.map((item) =>
          Math.floor((freeByItem.get(item.inventory_item_id) ?? 0) / Math.max(1, item.required_quantity ?? 1))
        )
      )
      return [variant.id, Math.max(0, units)]
    })
  )
}

type ListedProduct = {
  variants?: ListedVariant[] | null
}

/**
 * Resolve each variant's `variant_availability.is_available` to whether a
 * shopper can buy it right now: the vendor has not marked it unavailable (or
 * the mark has expired) AND, when its inventory is tracked without backorders,
 * it has stock left in the store's sales channel, and the store hasn't switched
 * it off at the shopper's branch (`locationId`, with `container`). The storefront reads only
 * this flag, so stock quantities are never sent to it.
 *
 * Variants with no availability record that are buyable keep
 * `variant_availability: null`, as before.
 */
export async function resolveVariantAvailability(
  query: Omit<RemoteQueryFunction, symbol>,
  products: ListedProduct[],
  salesChannelIds: string[],
  options: { locationId?: string | null; inventory?: IInventoryService; container?: MedusaContainer } = {}
): Promise<void> {
  const variants = products.flatMap((product) => product.variants ?? [])

  // Switched off by the store at the shopper's branch: not buyable there.
  const offAtBranch =
    options.container && options.locationId
      ? await listVariantsOffAtBranch(
          options.container,
          variants.map((variant) => variant.id),
          options.locationId
        )
      : new Set<string>()

  const trackedIds = variants
    .filter((variant) => variant.manage_inventory && !variant.allow_backorder)
    .map((variant) => variant.id)

  const inStock = new Set<string>(variants.map((variant) => variant.id))

  const quantities = new Map<string, number | null>()
  if (trackedIds.length && options.locationId && options.inventory) {
    // The customer's branch (from their pincode): only its stock counts.
    for (const [id, quantity] of await availableAtLocation(
      query,
      options.inventory,
      trackedIds,
      options.locationId
    )) {
      quantities.set(id, quantity)
    }
  } else if (trackedIds.length) {
    // Same rule as Medusa's own inventory_quantity: stock is counted per sales
    // channel when the publishable key pins exactly one.
    const availability =
      salesChannelIds.length === 1
        ? await getVariantAvailability(query, {
            variant_ids: trackedIds,
            sales_channel_id: salesChannelIds[0],
          })
        : await getTotalVariantAvailability(query, { variant_ids: trackedIds })
    for (const id of trackedIds) {
      quantities.set(id, availability[id]?.availability ?? null)
    }
  }

  if (quantities.size) {
    for (const id of trackedIds) {
      const quantity = quantities.get(id)
      // null = no inventory item linked; leave it to the cart to decide.
      if (quantity !== null && quantity !== undefined && quantity <= 0) {
        inStock.delete(id)
      }
    }
  }

  for (const variant of variants) {
    variant.availability = offAtBranch.has(variant.id)
      ? { state: "out_of_stock" }
      : toStockAvailability(quantities.has(variant.id) ? (quantities.get(variant.id) ?? null) : null)
  }

  const now = new Date()
  for (const variant of variants) {
    const record = variant.variant_availability ?? null
    const available =
      isVariantAvailable(record, now) && inStock.has(variant.id) && !offAtBranch.has(variant.id)

    if (!record && available) {
      continue
    }

    variant.variant_availability = {
      ...(record ?? { unavailable_until: null }),
      is_available: available,
    }
  }
}
