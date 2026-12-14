import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules, RefillDispatchStatus } from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"

export const OPEN_DISPATCH_STATUSES = [
  RefillDispatchStatus.DRY_RUN,
  RefillDispatchStatus.REVIEW,
  RefillDispatchStatus.PENDING,
  RefillDispatchStatus.SENDING,
]

/**
 * A phone as staff see it in the panel: `+91 98•••••12`. The full number stays
 * on the server; staff need it only for callbacks (R3).
 */
export function maskPhone(e164: string): string {
  if (/^\+91\d{10}$/.test(e164)) {
    return `+91 ${e164.slice(3, 5)}•••••${e164.slice(-2)}`
  }
  return e164.length > 6 ? `${e164.slice(0, 4)}•••••${e164.slice(-2)}` : "•••••"
}

type DispatchRecord = {
  id: string
  phone_e164: string
  greeting_name: string
  location_external_id: string | null
  due_on: string
  status: string
  cancel_reason: string | null
  items: unknown
  sent_at: Date | string | null
  provider_broadcast_id?: string | null
  reply: string | null
  converted_at: Date | string | null
  created_at: Date | string
}

type DispatchItemView = {
  item_names: string[]
  last_purchased_on: string
  cycle_days: number
  confidence: string
  next_due_on: string
}

/** A reminder for the panel: masked phone, branch name, the medicines due. */
export function toReviewDispatch(row: DispatchRecord, locationNames: Map<string, string>) {
  return {
    id: row.id,
    phone: maskPhone(row.phone_e164),
    greeting_name: row.greeting_name,
    location_external_id: row.location_external_id,
    location_name: row.location_external_id ? locationNames.get(row.location_external_id) ?? null : null,
    due_on: row.due_on,
    status: row.status,
    cancel_reason: row.cancel_reason,
    items: ((row.items as DispatchItemView[] | null) ?? []).map((item) => ({
      item_names: item.item_names,
      last_purchased_on: item.last_purchased_on,
      cycle_days: item.cycle_days,
      confidence: item.confidence,
      next_due_on: item.next_due_on,
    })),
    sent_at: row.sent_at,
    /** Set when it went out in a messaging-provider broadcast. */
    provider_broadcast_id: row.provider_broadcast_id ?? null,
    reply: row.reply,
    converted_at: row.converted_at,
    created_at: row.created_at,
  }
}

/** Branch names by external location id for a store's provider. */
export async function locationNamesOf(
  container: MedusaContainer,
  sellerId: string,
  providerId: string | null
): Promise<Map<string, string>> {
  if (!providerId) {
    return new Map()
  }
  const locations = await container
    .resolve<IntegrationModuleService>(MercurModules.INTEGRATION)
    .listIntegrationLocations({ seller_id: sellerId, provider_id: providerId }, { take: null })
  return new Map(locations.map((l: { external_id: string; name: string }) => [l.external_id, l.name]))
}
