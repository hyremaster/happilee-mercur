import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { branchKey, listBranchUnavailable } from "../../../modules/variant-availability/utils/branch-availability"

export type RoutedLine = { line_item_id?: string; variant_id: string; quantity: number }

export type UnavailableItem = {
  line_item_id?: string
  variant_id: string
  requested: number
  /** Units the chosen branch can sell (stocked minus reserved). */
  available: number
}

export type FulfilmentChoice = {
  /** The branch to fulfil from; null when there's no branch to choose from. */
  location_id: string | null
  unavailable_items: UnavailableItem[]
}

type VariantRow = {
  id: string
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  inventory_items?: { inventory_item_id: string; required_quantity?: number | null }[]
}

/**
 * Units of each variant a shopper can buy at each branch: stocked minus
 * reserved per linked inventory item, divided by how many one unit needs.
 * `Infinity` when stock isn't tracked (no inventory management, backorders
 * allowed, or no inventory item linked). 0 where the store switched the
 * variant off at that branch.
 */
export async function availableUnitsByBranch(
  container: MedusaContainer,
  variantIds: string[],
  branchIds: string[]
): Promise<Map<string, Map<string, number>>> {
  const result = new Map<string, Map<string, number>>()
  if (!variantIds.length || !branchIds.length) {
    return result
  }

  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: [
      "id",
      "manage_inventory",
      "allow_backorder",
      "inventory_items.inventory_item_id",
      "inventory_items.required_quantity",
    ],
    filters: { id: [...new Set(variantIds)] },
  })
  const variants = data as unknown as VariantRow[]

  const itemIds = [
    ...new Set(variants.flatMap((v) => (v.inventory_items ?? []).map((i) => i.inventory_item_id))),
  ]
  const levels = itemIds.length
    ? await container.resolve(Modules.INVENTORY).listInventoryLevels({
        inventory_item_id: itemIds,
        location_id: branchIds,
      })
    : []
  const free = new Map(
    levels.map((l) => [
      `${l.inventory_item_id}:${l.location_id}`,
      Number(l.stocked_quantity) - Number(l.reserved_quantity),
    ])
  )

  // Switched off at a branch by the store: none there, whatever the stock.
  const switchedOff = await listBranchUnavailable(
    container,
    variants.map((v) => v.id),
    branchIds
  )

  for (const variant of variants) {
    const perBranch = new Map<string, number>()
    const items = variant.inventory_items ?? []
    const untracked = !variant.manage_inventory || !!variant.allow_backorder || !items.length
    for (const branchId of branchIds) {
      perBranch.set(
        branchId,
        switchedOff.has(branchKey(variant.id, branchId))
          ? 0
          : untracked
          ? Infinity
          : Math.max(
              0,
              Math.min(
                ...items.map((item) =>
                  Math.floor(
                    (free.get(`${item.inventory_item_id}:${branchId}`) ?? 0) /
                      Math.max(1, item.required_quantity ?? 1)
                  )
                )
              )
            )
      )
    }
    result.set(variant.id, perBranch)
  }
  return result
}

/**
 * Pick the branch an order should come from (P5 routing rules, with D-048's
 * pincode branches as candidates). `branches` is in preference order (nearest
 * first). The first branch with every line in stock wins; if none has
 * everything, the one missing the fewest lines is chosen and the rest are
 * listed as unavailable, so the customer can remove them before paying.
 */
export async function resolveFulfilmentLocation(
  container: MedusaContainer,
  branches: string[],
  lines: RoutedLine[]
): Promise<FulfilmentChoice> {
  if (!branches.length) {
    return { location_id: null, unavailable_items: [] }
  }

  // The same variant on two lines needs both quantities from one branch.
  const wanted = new Map<string, number>()
  for (const line of lines) {
    wanted.set(line.variant_id, (wanted.get(line.variant_id) ?? 0) + line.quantity)
  }
  const units = await availableUnitsByBranch(container, [...wanted.keys()], branches)
  const availableAt = (variantId: string, branchId: string) =>
    units.get(variantId)?.get(branchId) ?? Infinity

  let best: { branch: string; missing: RoutedLine[] } | null = null
  for (const branch of branches) {
    const missing = lines.filter(
      (line) => availableAt(line.variant_id, branch) < (wanted.get(line.variant_id) ?? line.quantity)
    )
    if (!missing.length) {
      return { location_id: branch, unavailable_items: [] }
    }
    if (!best || missing.length < best.missing.length) {
      best = { branch, missing }
    }
  }

  const chosen = best as { branch: string; missing: RoutedLine[] }
  return {
    location_id: chosen.branch,
    unavailable_items: chosen.missing.map((line) => ({
      ...(line.line_item_id ? { line_item_id: line.line_item_id } : {}),
      variant_id: line.variant_id,
      requested: line.quantity,
      available: availableAt(line.variant_id, chosen.branch),
    })),
  }
}
