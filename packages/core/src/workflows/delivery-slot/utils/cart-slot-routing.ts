import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import {
  CustomerLocation,
  cartCustomerLocation,
  findServingBranches,
  listSellerBranchIds,
} from "../../marketplace-profile/utils/branch-serviceability"
import { resolveFulfilmentLocation } from "../../routing/utils/resolve-fulfilment-location"

type CartQueryRow = {
  id: string
  completed_at?: string | null
  metadata?: Record<string, unknown> | null
  shipping_address?: {
    postal_code?: string | null
    metadata?: Record<string, unknown> | null
  } | null
  shipping_methods?: {
    id: string
    shipping_option_id?: string | null
  }[]
  items?: {
    id: string
    variant_id?: string | null
    quantity: number | string
    variant?: { product?: { seller?: { id?: string } | null } | null } | null
  }[]
}

export type LocationSlotDetail = {
  stock_location_id: string
  is_active: boolean
  is_online_enabled?: boolean | null
  latitude: number | null
  longitude: number | null
  opening_hours?: Record<string, unknown> | null
  timezone?: string | null
  prep_minutes?: number | null
  within12h_capacity?: number | null
}

export type CartDeliveryContext =
  | {
      deliverable: false
      reason: string
      seller_id: string | null
      location_id: null
      location_detail: null
      customer_location: CustomerLocation | null
      cart: CartQueryRow
    }
  | {
      deliverable: true
      seller_id: string | null
      location_id: string | null
      location_detail: LocationSlotDetail | null
      customer_location: CustomerLocation | null
      cart: CartQueryRow
    }

/**
 * Resolves the routed fulfilling branch (`location_id`) for a cart using the
 * shared P5 routing helper, falling back to the chosen shipping option's
 * location or the seller's first branch when Area Sense has no per-branch areas.
 */
export async function resolveCartDeliveryContext(
  container: MedusaContainer,
  cartId: string
): Promise<CartDeliveryContext> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "completed_at",
      "metadata",
      "shipping_address.postal_code",
      "shipping_address.metadata",
      "shipping_methods.id",
      "shipping_methods.shipping_option_id",
      "items.id",
      "items.variant_id",
      "items.quantity",
      "items.variant.product.seller.id",
    ],
    filters: { id: cartId },
  })

  const cart = data[0] as CartQueryRow | undefined
  if (!cart) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Cart with id: ${cartId} was not found`
    )
  }

  const lines: { line_item_id: string; variant_id: string; quantity: number }[] = []
  let sellerId: string | null =
    typeof cart.metadata?.seller_id === "string" ? cart.metadata.seller_id : null

  for (const item of cart.items ?? []) {
    const itemSellerId = item.variant?.product?.seller?.id ?? null
    if (!sellerId && itemSellerId) {
      sellerId = itemSellerId
    }
    if (item.variant_id) {
      lines.push({
        line_item_id: item.id,
        variant_id: item.variant_id,
        quantity: Number(item.quantity),
      })
    }
  }

  const customerLocation = cartCustomerLocation(cart.shipping_address)
  let locationId: string | null = null

  if (sellerId && customerLocation) {
    const serving = await findServingBranches(container, sellerId, customerLocation)
    if (!serving.deliverable) {
      return {
        deliverable: false,
        reason: serving.reason,
        seller_id: sellerId,
        location_id: null,
        location_detail: null,
        customer_location: customerLocation,
        cart,
      }
    }
    if (serving.branches.length > 0) {
      if (lines.length > 0) {
        const choice = await resolveFulfilmentLocation(
          container,
          serving.branches,
          lines
        )
        locationId = choice.location_id ?? serving.branches[0]
      } else {
        locationId = serving.branches[0]
      }
    }
  }

  // Fallback 1: location of a shipping method already chosen on the cart.
  if (!locationId && cart.shipping_methods?.length) {
    const optionIds = cart.shipping_methods
      .map((sm) => sm.shipping_option_id)
      .filter((id): id is string => !!id)
    if (optionIds.length) {
      const { data: options } = await query.graph({
        entity: "shipping_option",
        fields: ["id", "service_zone.fulfillment_set.location.id"],
        filters: { id: optionIds },
      })
      const firstLoc = (
        options as {
          service_zone?: { fulfillment_set?: { location?: { id?: string } | null } | null } | null
        }[]
      ).find((o) => o.service_zone?.fulfillment_set?.location?.id)
      locationId = firstLoc?.service_zone?.fulfillment_set?.location?.id ?? null
    }
  }

  // Fallback 2: seller's first branch (when Area Sense is not configured or has no branch-mapped areas).
  if (!locationId && sellerId) {
    const branches = await listSellerBranchIds(container, sellerId)
    locationId = branches[0] ?? null
  }

  let locationDetail: LocationSlotDetail | null = null
  if (locationId) {
    const profileService = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const [detail] = await profileService.listStoreLocationDetails(
      { stock_location_id: locationId },
      { take: 1 }
    )
    if (detail) {
      locationDetail = detail as unknown as LocationSlotDetail
    }
  }

  return {
    deliverable: true,
    seller_id: sellerId,
    location_id: locationId,
    location_detail: locationDetail,
    customer_location: customerLocation,
    cart,
  }
}
