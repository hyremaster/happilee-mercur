import { MedusaContainer } from "@medusajs/framework"

import { listVariantsOffAtBranch } from "../../../modules/variant-availability/utils/branch-availability"
import { isVariantAvailable } from "../../../modules/variant-availability/utils/is-variant-available"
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

/** 404 unless the branch is one of this store's that the member may use. */
export const assertBranchVisible = async (
  scope: MedusaContainer,
  sellerId: string,
  allowed: string[] | null,
  branchId: string
): Promise<void> => {
  const visible = branchId
    ? await listVisibleBranches(scope, sellerId, allowed)
    : []
  if (!visible.some((branch) => branch.id === branchId)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Branch not found: ${branchId || "(empty)"}`)
  }
}

export type BranchProduct = {
  variants?: ({ id: string; branch?: unknown } & Record<string, unknown>)[] | null
}

/**
 * Adds `branch` to each listed variant for one branch:
 * `is_available` = not switched off at that branch; `on_sale` = also on
 * store-wide. Stock is separate (inventory levels).
 */
export const attachBranchAvailability = async (
  scope: MedusaContainer,
  products: BranchProduct[],
  branchId: string
): Promise<void> => {
  const variants = products.flatMap((product) => product.variants ?? []).filter((v) => v?.id)
  if (!variants.length) {
    return
  }
  const ids = variants.map((variant) => variant.id)
  const [off, { data: storeWide }] = await Promise.all([
    listVariantsOffAtBranch(scope, ids, branchId),
    scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["id", "variant_availability.is_available", "variant_availability.unavailable_until"],
      filters: { id: ids },
    }),
  ])
  const onStoreWide = new Map(
    (storeWide as { id: string; variant_availability?: { is_available?: boolean | null; unavailable_until?: Date | string | null } | null }[])
      .map((row) => [row.id, isVariantAvailable(row.variant_availability)])
  )
  for (const variant of variants) {
    const switchedOff = off.has(variant.id)
    variant.branch = {
      location_id: branchId,
      is_available: !switchedOff,
      on_sale: (onStoreWide.get(variant.id) ?? true) && !switchedOff,
    }
  }
}
