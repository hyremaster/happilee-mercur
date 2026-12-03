import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import {
  cartCustomerLocation,
  findServingBranches,
} from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import {
  resolveFulfilmentLocation,
  UnavailableItem,
} from "../../../../../workflows/routing/utils/resolve-fulfilment-location"

type CartRow = {
  shipping_address?: {
    postal_code?: string | null
    metadata?: Record<string, unknown> | null
  } | null
  items?: {
    id: string
    variant_id?: string | null
    quantity: number | string
    variant?: { product?: { seller?: { id?: string } | null } | null } | null
  }[]
}

type SellerFulfilment =
  | { seller_id: string; deliverable: true; location_id: string | null; unavailable_items: UnavailableItem[] }
  | {
      seller_id: string
      deliverable: false
      location_id: null
      unavailable_items: UnavailableItem[]
      reason: string
    }

/**
 * POST /store/carts/:id/fulfilment-check
 *
 * Before payment: for each seller in the cart, whether it delivers to the
 * cart's address, the branch the order would come from, and the lines that
 * branch can't supply (FR-CART-006). The storefront lets the customer remove
 * those; completion refuses an order the chosen branch can't fill.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: [
      "shipping_address.postal_code",
      "shipping_address.metadata",
      "items.id",
      "items.variant_id",
      "items.quantity",
      "items.variant.product.seller.id",
    ],
    filters: { id: req.params.id },
  })
  const cart = data[0] as CartRow | undefined
  if (!cart) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Cart with id: ${req.params.id} was not found`)
  }

  const location = cartCustomerLocation(cart.shipping_address)
  if (!location) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Add a pincode or delivery location to the cart first."
    )
  }

  const linesBySeller = new Map<string, { line_item_id: string; variant_id: string; quantity: number }[]>()
  for (const item of cart.items ?? []) {
    const sellerId = item.variant?.product?.seller?.id
    if (!sellerId || !item.variant_id) {
      continue
    }
    const lines = linesBySeller.get(sellerId) ?? []
    lines.push({ line_item_id: item.id, variant_id: item.variant_id, quantity: Number(item.quantity) })
    linesBySeller.set(sellerId, lines)
  }

  const sellers: SellerFulfilment[] = []
  for (const [sellerId, lines] of linesBySeller) {
    const serving = await findServingBranches(req.scope, sellerId, location)
    if (!serving.deliverable) {
      sellers.push({
        seller_id: sellerId,
        deliverable: false,
        location_id: null,
        unavailable_items: [],
        reason: serving.reason,
      })
      continue
    }
    const choice = await resolveFulfilmentLocation(req.scope, serving.branches, lines)
    sellers.push({ seller_id: sellerId, deliverable: true, ...choice })
  }

  res.json({ sellers })
}
