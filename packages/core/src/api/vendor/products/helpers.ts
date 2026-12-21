import { MedusaContainer } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

export const validateSellerProduct = async (
  scope: MedusaContainer,
  sellerId: string,
  productId: string
) => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [sellerProduct],
  } = await query.graph({
    entity: "product_seller",
    filters: {
      seller_id: sellerId,
      product_id: productId,
    },
    fields: ["seller_id", "product_id"],
  })

  if (!sellerProduct) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product with id: ${productId} was not found`
    )
  }
}

/**
 * The branches an availability change applies to, checked against the store
 * and the member's branch access. `null` = every branch (store-wide), which a
 * branch-limited member may not do.
 */
export const resolveAvailabilityBranches = async (
  scope: MedusaContainer,
  sellerId: string,
  allowed: string[] | null,
  locationIds: string[] | undefined
): Promise<string[] | null> => {
  if (!locationIds) {
    if (allowed) {
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "You can only change availability at your own branches: send location_ids."
      )
    }
    return null
  }
  const ids = [...new Set(locationIds)]
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "stock_location_seller",
    fields: ["stock_location_id"],
    filters: { seller_id: sellerId, stock_location_id: ids },
  })
  const owned = new Set((data as { stock_location_id: string }[]).map((row) => row.stock_location_id))
  const unknown = ids.filter((id) => !owned.has(id))
  if (unknown.length) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Branches not found in this store: ${unknown.join(", ")}`)
  }
  if (allowed) {
    const outside = ids.filter((id) => !allowed.includes(id))
    if (outside.length) {
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        `You can only change availability at your own branches: ${outside.join(", ")}`
      )
    }
  }
  return ids
}

/** The store's branches this member may see, with names, in name order. */
export const listVisibleBranches = async (
  scope: MedusaContainer,
  sellerId: string,
  allowed: string[] | null
): Promise<{ id: string; name: string }[]> => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "stock_location_seller",
    fields: ["stock_location_id"],
    filters: { seller_id: sellerId },
  })
  const ids = (data as { stock_location_id: string }[])
    .map((row) => row.stock_location_id)
    .filter((id) => !allowed || allowed.includes(id))
  if (!ids.length) {
    return []
  }
  const { data: locations } = await query.graph({
    entity: "stock_location",
    fields: ["id", "name"],
    filters: { id: ids },
  })
  return (locations as { id: string; name: string }[]).sort((a, b) => a.name.localeCompare(b.name))
}
