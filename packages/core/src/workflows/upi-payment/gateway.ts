import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules, StorePaymentGatewayType } from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../modules/marketplace-profile/service"
import type { RazorpayKeys } from "./razorpay-client"

export type StoreRazorpayAccount = RazorpayKeys & {
  gateway_id: string
  webhook_secret: string | null
  upi_intent_enabled: boolean
}

type GatewayRow = {
  id: string
  is_active?: boolean | null
  credentials?: Record<string, unknown> | null
  metadata?: Record<string, unknown> | null
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null

function toAccount(row: GatewayRow): StoreRazorpayAccount | null {
  const key_id = text(row.credentials?.key_id)
  const key_secret = text(row.credentials?.key_secret)
  if (!key_id || !key_secret) {
    return null
  }
  return {
    gateway_id: row.id,
    key_id,
    key_secret,
    // A secret set only for the UPI webhook (manual dashboard setup) wins.
    webhook_secret:
      text(row.credentials?.upi_webhook_secret) ??
      text(row.credentials?.webhook_secret),
    upi_intent_enabled: row.metadata?.upi_intent_enabled === true,
  }
}

/**
 * A store's Razorpay account. With `keyId`, the gateway holding that key (the
 * account an order was created on, even if since deactivated), falling back to
 * the active one for a rotated key on the same account.
 */
export async function findStoreRazorpayAccount(
  container: MedusaContainer,
  sellerId: string,
  keyId?: string
): Promise<StoreRazorpayAccount | null> {
  const service = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const rows = (await service.listStorePaymentGateways({
    seller_id: sellerId,
    gateway: StorePaymentGatewayType.RAZORPAY,
  })) as unknown as GatewayRow[]

  const active = rows.find((r) => r.is_active)
  const byKey = keyId
    ? rows.find((r) => r.credentials?.key_id === keyId)
    : undefined
  const row = byKey ?? active
  return row ? toAccount(row) : null
}
