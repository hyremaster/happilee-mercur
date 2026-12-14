import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { MercurModules, RefillConsentMode, RefillReminderConfigDTO, RefillSinglePurchaseMode } from "@mercurjs/types"

import type RefillReminderModuleService from "../../../modules/refill-reminder/service"

type ConfigSettings = Omit<RefillReminderConfigDTO, "id" | "seller_id">

/** Settings a store has until it saves its own (refill-reminders plan §6.1). */
export const REFILL_CONFIG_DEFAULTS: ConfigSettings = {
  provider_id: null,
  is_enabled: false,
  dry_run: true,
  consent_mode: RefillConsentMode.OPT_OUT,
  lead_days: 3,
  consolidation_days: 4,
  cooldown_days: 14,
  lapse_after_days: 30,
  max_unanswered: 2,
  single_purchase_mode: RefillSinglePurchaseMode.TWICE_THEN_ONCE_DAILY,
  single_purchase_min_quantity: 10,
  review_estimated: true,
  min_cycle_days: 7,
  max_cycle_days: 100,
  lookback_days: 180,
  send_window_start_min: 570,
  send_window_end_min: 1170,
  daily_send_cap: 200,
  excluded_attributes: { prefix: ["CR", "RR"] },
  excluded_location_ids: [],
  messaging_provider_id: null,
  template_name: null,
  estimated_template_name: null,
  template_language: "en",
  halted_reason: null,
  alert_phones: [],
  last_run: null,
}

type ConfigView = Omit<RefillReminderConfigDTO, "id"> & { id: string | null }

const serviceOf = (container: MedusaContainer) =>
  container.resolve<RefillReminderModuleService>(MercurModules.REFILL_REMINDER)

const toView = (row: Record<string, unknown>): ConfigView => {
  const view = { ...REFILL_CONFIG_DEFAULTS, ...row } as ConfigView
  return {
    ...view,
    excluded_attributes: (row.excluded_attributes as ConfigView["excluded_attributes"] | null) ?? {
      ...REFILL_CONFIG_DEFAULTS.excluded_attributes,
    },
    excluded_location_ids: (row.excluded_location_ids as string[] | null) ?? [],
    alert_phones: (row.alert_phones as string[] | null) ?? [],
  }
}

/** The store's settings, or the defaults when it hasn't saved any. */
export async function retrieveRefillConfig(container: MedusaContainer, sellerId: string): Promise<ConfigView> {
  const [row] = await serviceOf(container).listRefillReminderConfigs({ seller_id: sellerId }, { take: 1 })
  return row
    ? toView(row as unknown as Record<string, unknown>)
    : { ...REFILL_CONFIG_DEFAULTS, excluded_location_ids: [], alert_phones: [], id: null, seller_id: sellerId }
}

/** Save the given settings over the current ones, checking the combined result. */
export async function saveRefillConfig(
  container: MedusaContainer,
  sellerId: string,
  changes: Partial<Omit<RefillReminderConfigDTO, "id" | "seller_id">>
): Promise<ConfigView> {
  const current = await retrieveRefillConfig(container, sellerId)
  const next = { ...current, ...changes }
  if (next.min_cycle_days > next.max_cycle_days) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The shortest refill interval can't be longer than the longest."
    )
  }
  if (next.send_window_start_min >= next.send_window_end_min) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "The sending window must end after it starts.")
  }

  const service = serviceOf(container)
  const { id: _id, ...settings } = next
  // JSON columns are typed as objects by the data model; arrays are stored as JSON too.
  const data = settings as unknown as Parameters<RefillReminderModuleService["createRefillReminderConfigs"]>[0]
  if (current.id) {
    await service.replaceRefillReminderConfig({ ...data, id: current.id })
  } else {
    await service.createRefillReminderConfigs({ ...data, seller_id: sellerId })
  }
  return retrieveRefillConfig(container, sellerId)
}
