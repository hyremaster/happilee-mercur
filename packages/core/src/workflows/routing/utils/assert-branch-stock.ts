import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import {
  cartCustomerLocation,
  findServingBranches,
} from "../../marketplace-profile/utils/branch-serviceability"
import { availableUnitsByBranch } from "./resolve-fulfilment-location"

type CartRow = {
  shipping_address?: {
    postal_code?: string | null
    metadata?: Record<string, unknown> | null
  } | null
  items?: { id: string; variant_id?: string | null; quantity: number | string }[]
}

type VariantRow = {
  id: string
  title?: string | null
  product?: { title?: string | null; seller?: { id?: string } | null } | null
}

export type CartQuantityChange =
  | { kind: "add"; variant_id: string; quantity: number }
  | { kind: "set"; line_item_id: string; quantity: number }

/**
 * FR-CAT-008: once a cart has an address, an item can only go in (or grow) if
 * one of the branches serving that address has enough of it. The whole cart's
 * quantity of the variant must fit one branch, since one branch fills the
 * order. Carts without an address, sellers whose areas name no branch, and an
 * Area Sense outage are left to the existing checks.
 */
export async function assertBranchStockForCart(
  container: MedusaContainer,
  cartId: string,
  changes: CartQuantityChange[]
): Promise<void> {
  if (!changes.length) {
    return
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: [
      "shipping_address.postal_code",
      "shipping_address.metadata",
      "items.id",
      "items.variant_id",
      "items.quantity",
    ],
    filters: { id: cartId },
  })
  const cart = carts[0] as CartRow | undefined
  const location = cartCustomerLocation(cart?.shipping_address)
  if (!cart || !location) {
    return
  }

  // The cart's quantity per variant after the change.
  const totals = new Map<string, number>()
  for (const item of cart.items ?? []) {
    if (item.variant_id) {
      totals.set(item.variant_id, (totals.get(item.variant_id) ?? 0) + Number(item.quantity))
    }
  }
  const grown = new Set<string>()
  for (const change of changes) {
    if (change.kind === "add") {
      totals.set(change.variant_id, (totals.get(change.variant_id) ?? 0) + change.quantity)
      grown.add(change.variant_id)
    } else {
      const item = (cart.items ?? []).find((i) => i.id === change.line_item_id)
      if (item?.variant_id && change.quantity > Number(item.quantity)) {
        totals.set(
          item.variant_id,
          (totals.get(item.variant_id) ?? 0) + change.quantity - Number(item.quantity)
        )
        grown.add(item.variant_id)
      }
    }
  }
  if (!grown.size) {
    return
  }

  const { data } = await query.graph({
    entity: "variant",
    fields: ["id", "title", "product.title", "product.seller.id"],
    filters: { id: [...grown] },
  })
  const variants = data as unknown as VariantRow[]

  const bySeller = new Map<string, VariantRow[]>()
  for (const variant of variants) {
    const sellerId = variant.product?.seller?.id
    if (sellerId) {
      bySeller.set(sellerId, [...(bySeller.get(sellerId) ?? []), variant])
    }
  }

  const refused: string[] = []
  for (const [sellerId, sellerVariants] of bySeller) {
    let branches: string[]
    try {
      const serving = await findServingBranches(container, sellerId, location, { branchesOnly: true })
      // Not deliverable: pickup may still be chosen; checkout handles delivery.
      if (!serving.deliverable || !serving.branches.length) {
        continue
      }
      branches = serving.branches
    } catch {
      continue
    }
    const units = await availableUnitsByBranch(
      container,
      sellerVariants.map((v) => v.id),
      branches
    )
    for (const variant of sellerVariants) {
      const wanted = totals.get(variant.id) ?? 0
      const fits = branches.some((branch) => (units.get(variant.id)?.get(branch) ?? Infinity) >= wanted)
      if (!fits) {
        const name = [variant.product?.title, variant.title].filter(Boolean).join(" ")
        refused.push(`"${name || variant.id}"`)
      }
    }
  }

  if (refused.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `${refused.join(", ")} isn't available at the store that delivers to your address in that quantity.`
    )
  }
}
