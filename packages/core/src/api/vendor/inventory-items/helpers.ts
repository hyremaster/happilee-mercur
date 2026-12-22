import { MedusaContainer } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

export const refetchInventoryItem = async (
  inventoryItemId: string,
  scope: MedusaContainer,
  fields: string[]
) => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [inventoryItem],
  } = await query.graph({
    entity: "inventory_item",
    filters: { id: inventoryItemId },
    fields,
  })

  return inventoryItem
}

type ItemTotals = {
  id: string
  stocked_quantity?: unknown
  reserved_quantity?: unknown
  available_quantity?: unknown
}

/**
 * An item's own totals cover every branch. For a member limited to some
 * branches, count only theirs. Totals that weren't asked for stay left out.
 */
export const limitTotalsToBranches = async <T>(
  scope: MedusaContainer,
  items: T[],
  allowed: string[] | null
): Promise<T[]> => {
  if (!allowed || !items.length) {
    return items
  }
  const rows = items as unknown as ItemTotals[]
  const { data } = allowed.length
    ? await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "inventory_level",
        fields: ["inventory_item_id", "stocked_quantity", "reserved_quantity"],
        filters: { inventory_item_id: rows.map((item) => item.id), location_id: allowed },
      })
    : { data: [] }
  const totals = new Map<string, { stocked: number; reserved: number }>()
  for (const level of data) {
    const total = totals.get(level.inventory_item_id) ?? { stocked: 0, reserved: 0 }
    total.stocked += Number(level.stocked_quantity)
    total.reserved += Number(level.reserved_quantity)
    totals.set(level.inventory_item_id, total)
  }
  return rows.map((item) => {
    const { stocked, reserved } = totals.get(item.id) ?? { stocked: 0, reserved: 0 }
    return {
      ...item,
      ...("stocked_quantity" in item ? { stocked_quantity: stocked } : {}),
      ...("reserved_quantity" in item ? { reserved_quantity: reserved } : {}),
      ...("available_quantity" in item ? { available_quantity: stocked - reserved } : {}),
    }
  }) as unknown as T[]
}

export const validateSellerInventoryItem = async (
  scope: MedusaContainer,
  sellerId: string,
  inventoryItemId: string
) => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [sellerInventoryItem],
  } = await query.graph({
    entity: "inventory_item_seller",
    filters: {
      seller_id: sellerId,
      inventory_item_id: inventoryItemId,
    },
    fields: ["seller_id"],
  })

  if (!sellerInventoryItem) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Inventory item with id: ${inventoryItemId} was not found`
    )
  }
}
