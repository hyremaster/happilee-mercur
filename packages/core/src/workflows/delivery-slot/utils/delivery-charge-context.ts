import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  DeliverySlotPromiseType,
  DeliverySlotType,
  MercurModules,
} from "@mercurjs/types"

import {
  ChargeSlotType,
  DEFAULT_SLOT_TIMEZONE,
  DeliveryChargeRuleLike,
  DeliverySlotModuleService,
  calculateDeliveryCharge,
  haversineDistanceKm,
  parseSlotKey,
} from "../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { cartCustomerLocation } from "../../marketplace-profile/utils/branch-serviceability"

export type DeliveryChargeContextPayload = {
  rule: DeliveryChargeRuleLike | null
  subtotal: number
  distance_km: number | null
  slot_type: ChargeSlotType
}

type CartItemsRow = {
  id: string
  metadata?: Record<string, unknown> | null
  shipping_address?: {
    postal_code?: string | null
    metadata?: Record<string, unknown> | null
  } | null
  items?: {
    unit_price?: number | string | null
    quantity?: number | string | null
    variant?: { product?: { seller?: { id?: string } | null } | null } | null
  }[]
}

function sumCartSubtotal(items: CartItemsRow["items"]): number {
  let total = 0
  for (const item of items ?? []) {
    const unit = Number(item.unit_price ?? 0)
    const qty = Number(item.quantity ?? 0)
    if (Number.isFinite(unit) && Number.isFinite(qty) && unit > 0 && qty > 0) {
      total += unit * qty
    }
  }
  return total
}

async function resolveCartSlotType(
  container: MedusaContainer,
  cartId: string,
  cartMetadata?: Record<string, unknown> | null
): Promise<ChargeSlotType> {
  const slotService = container.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const hold = await slotService.getHoldByCartId(cartId)
  const slotKey =
    hold?.slot_key ??
    (typeof cartMetadata?.delivery_slot_key === "string"
      ? cartMetadata.delivery_slot_key
      : null)

  if (!slotKey) {
    return "standard"
  }

  let parsed: ReturnType<typeof parseSlotKey>
  try {
    parsed = parseSlotKey(slotKey)
  } catch {
    return "standard"
  }

  if (
    parsed.is_within_12h ||
    hold?.promise_type === DeliverySlotPromiseType.WITHIN_12H
  ) {
    return "within_12h"
  }

  const profileService = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [detail] = await profileService.listStoreLocationDetails(
    { stock_location_id: parsed.stock_location_id },
    { take: 1 }
  )
  const timezone = detail?.timezone || DEFAULT_SLOT_TIMEZONE

  const { slot } = await slotService.resolveSingleSlot({
    slot_key: slotKey,
    exclude_cart_id: cartId,
    timezone,
  })
  return slot?.type === DeliverySlotType.EXPRESS ? "express" : "standard"
}

/**
 * Builds the calculation payload passed to the `local-delivery` calculated
 * fulfillment provider for a specific `(cart, seller, stock_location)`.
 */
export async function buildDeliveryChargeContext(
  container: MedusaContainer,
  input: {
    cart_id: string
    seller_id: string
    stock_location_id?: string | null
    subtotal?: number
    shipping_address?: CartItemsRow["shipping_address"]
    cart_metadata?: Record<string, unknown> | null
  }
): Promise<DeliveryChargeContextPayload> {
  const slotService = container.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const rule = await slotService.getDeliveryChargeRuleBySellerId(input.seller_id)

  let subtotal = input.subtotal
  let shippingAddress = input.shipping_address
  let cartMetadata = input.cart_metadata

  if (subtotal === undefined || shippingAddress === undefined) {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "cart",
        fields: [
          "id",
          "metadata",
          "shipping_address.postal_code",
          "shipping_address.metadata",
          "items.unit_price",
          "items.quantity",
        ],
        filters: { id: input.cart_id },
      })
    const cart = data[0] as CartItemsRow | undefined
    if (subtotal === undefined) {
      subtotal = sumCartSubtotal(cart?.items)
    }
    if (shippingAddress === undefined) {
      shippingAddress = cart?.shipping_address
    }
    if (cartMetadata === undefined) {
      cartMetadata = cart?.metadata
    }
  }

  let distanceKm: number | null = null
  const customerLoc = cartCustomerLocation(shippingAddress)
  if (
    input.stock_location_id &&
    customerLoc?.latitude !== undefined &&
    customerLoc?.longitude !== undefined
  ) {
    const profileService = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const [detail] = await profileService.listStoreLocationDetails(
      { stock_location_id: input.stock_location_id },
      { take: 1 }
    )
    if (typeof detail?.latitude === "number" && typeof detail?.longitude === "number") {
      distanceKm = haversineDistanceKm(
        { latitude: customerLoc.latitude, longitude: customerLoc.longitude },
        { latitude: detail.latitude, longitude: detail.longitude }
      )
    }
  }

  const slotType = await resolveCartSlotType(container, input.cart_id, cartMetadata)

  return {
    rule,
    subtotal: subtotal ?? 0,
    distance_km: distanceKm,
    slot_type: slotType,
  }
}

/**
 * Computes `free_delivery_remaining` for a cart response (FR-CART-005).
 * Returns `null` if the cart's seller has no active free-delivery threshold.
 */
export async function computeCartFreeDeliveryRemaining(
  container: MedusaContainer,
  cartId: string
): Promise<number | null> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: [
        "id",
        "metadata",
        "items.unit_price",
        "items.quantity",
        "items.variant.product.seller.id",
      ],
      filters: { id: cartId },
    })

  const cart = data[0] as CartItemsRow | undefined
  if (!cart) {
    return null
  }

  const sellerId =
    cart.items?.find((i) => i.variant?.product?.seller?.id)?.variant?.product
      ?.seller?.id ??
    (typeof cart.metadata?.seller_id === "string" ? cart.metadata.seller_id : null)

  if (!sellerId) {
    return null
  }

  const slotService = container.resolve<DeliverySlotModuleService>(
    MercurModules.DELIVERY_SLOT
  )
  const rule = await slotService.getDeliveryChargeRuleBySellerId(sellerId)
  if (!rule || !rule.is_active || rule.free_above_subtotal === null) {
    return null
  }

  const subtotal = sumCartSubtotal(cart.items)
  return calculateDeliveryCharge({ rule, subtotal }).free_delivery_remaining
}
