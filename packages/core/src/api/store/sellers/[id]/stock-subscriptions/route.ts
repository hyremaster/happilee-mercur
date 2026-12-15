import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../modules/marketplace-profile/service"
import { listSellerBranchIds } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"
import { assertOpenSeller } from "../open-seller"
import { StoreCreateStockSubscriptionType } from "./validators"

const E164 = /^\+[1-9]\d{7,14}$/

/**
 * Normalizes a phone number to E.164. Bare 10-digit Indian mobile numbers
 * (starting with 6-9) default to `+91`.
 */
export function normalizeSubscriptionPhone(raw?: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  const digits = trimmed.replace(/[^\d]/g, "")
  if (!digits) return null
  if (trimmed.startsWith("+")) {
    const candidate = `+${digits}`
    return E164.test(candidate) ? candidate : null
  }
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`
  }
  if (digits.length >= 8 && digits.length <= 15) {
    const candidate = `+${digits}`
    return E164.test(candidate) ? candidate : null
  }
  return null
}

/**
 * GET /store/sellers/:id/stock-subscriptions
 *
 * Returns the authenticated customer's active back-in-stock subscriptions for
 * this store so the storefront can reflect "We'll notify you" across devices.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertOpenSeller(req.scope, sellerId)

  const customerId = req.auth_context?.actor_id
  if (!customerId) {
    res.json({ stock_subscriptions: [] })
    return
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const rows = await service.listStockSubscriptions(
    {
      seller_id: sellerId,
      customer_id: customerId,
      status: "active",
    },
    { order: { created_at: "DESC" }, take: 200 }
  )

  res.json({
    stock_subscriptions: rows.map((r) => ({
      id: r.id,
      product_id: r.product_id,
      variant_id: r.variant_id ?? null,
      stock_location_id: r.stock_location_id ?? null,
      status: r.status,
      created_at: r.created_at,
    })),
  })
}

/**
 * POST /store/sellers/:id/stock-subscriptions
 *
 * Records a customer's back-in-stock ("Notify me") request (KX-P11-04 / FR-CAT-008).
 * Idempotent per (seller, phone, product, variant, stock_location) while active.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<StoreCreateStockSubscriptionType>,
  res: MedusaResponse
) => {
  const sellerId = req.params.id
  await assertOpenSeller(req.scope, sellerId)

  const { product_id, variant_id, stock_location_id, phone: rawPhone } =
    req.validatedBody

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // Verify the product belongs to this seller.
  const { data: ownership } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: sellerId, product_id },
  })
  if (!ownership.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product '${product_id}' was not found for this store.`
    )
  }

  // Validate stock_location_id belongs to this seller when provided.
  const locationId = stock_location_id?.trim() || null
  if (locationId) {
    const branchIds = await listSellerBranchIds(req.scope, sellerId)
    if (!branchIds.includes(locationId)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Selected branch does not belong to this store."
      )
    }
  }

  // Resolve customer_id and phone (request phone or authenticated customer's phone).
  const customerId = req.auth_context?.actor_id || null
  let phone = normalizeSubscriptionPhone(rawPhone)
  if (!phone && customerId) {
    try {
      const customerService = req.scope.resolve(Modules.CUSTOMER) as {
        retrieveCustomer: (id: string) => Promise<{ phone?: string | null } | null>
      }
      const customer = await customerService.retrieveCustomer(customerId)
      phone = normalizeSubscriptionPhone(customer?.phone)
    } catch {
      // Customer lookup failed; fall through to validation error below.
    }
  }

  if (!phone) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A valid mobile number is required to subscribe for back-in-stock alerts."
    )
  }

  // Resolve variant_id (if omitted, bind to the product's single/first variant when available).
  let resolvedVariantId = variant_id?.trim() || null
  if (!resolvedVariantId) {
    const { data: variants } = await query.graph({
      entity: "variant",
      fields: ["id"],
      filters: { product_id },
    })
    if (variants.length === 1) {
      resolvedVariantId = (variants[0] as { id: string }).id
    }
  }

  const service = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )

  const existing = await service.listStockSubscriptions(
    {
      seller_id: sellerId,
      phone,
      product_id,
      variant_id: resolvedVariantId,
      stock_location_id: locationId,
      status: "active",
    },
    { take: 1 }
  )

  if (existing.length > 0) {
    const row = existing[0]
    res.status(200).json({
      stock_subscription: {
        id: row.id,
        product_id: row.product_id,
        variant_id: row.variant_id ?? null,
        stock_location_id: row.stock_location_id ?? null,
        status: row.status,
        created_at: row.created_at,
      },
      already_subscribed: true,
    })
    return
  }

  const created = await service.createStockSubscriptions({
    seller_id: sellerId,
    customer_id: customerId,
    phone,
    product_id,
    variant_id: resolvedVariantId,
    stock_location_id: locationId,
    status: "active",
  })

  res.status(201).json({
    stock_subscription: {
      id: created.id,
      product_id: created.product_id,
      variant_id: created.variant_id ?? null,
      stock_location_id: created.stock_location_id ?? null,
      status: created.status,
      created_at: created.created_at,
    },
    already_subscribed: false,
  })
}
