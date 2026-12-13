import { StoreIndustry } from "./common"

export enum StoreFeatureKey {
  BRANDS = "brands",
  MEGA_MENU = "mega_menu",
  HOME_BUILDER = "home_builder",
  DELIVERY_SLOTS = "delivery_slots",
  DELIVERY_CHARGE_RULES = "delivery_charge_rules",
  PRODUCT_SALE_RULES = "product_sale_rules",
  ERP_INTEGRATIONS = "erp_integrations",
  REFILL_REMINDERS = "refill_reminders",
}

export type StoreFeatureMap = Record<StoreFeatureKey, boolean>

export type StoreFeatureOverrides = Partial<Record<StoreFeatureKey, boolean>>

export type StoreFeatureOverridesInput = Partial<
  Record<StoreFeatureKey, boolean | null>
>

export interface ResolvedStoreFeaturesResponse {
  seller_id: string
  industry: StoreIndustry | null
  features: StoreFeatureMap
  defaults: StoreFeatureMap
  overrides: StoreFeatureOverrides
}

const ALL_OFF: StoreFeatureMap = {
  [StoreFeatureKey.BRANDS]: false,
  [StoreFeatureKey.MEGA_MENU]: false,
  [StoreFeatureKey.HOME_BUILDER]: false,
  [StoreFeatureKey.DELIVERY_SLOTS]: false,
  [StoreFeatureKey.DELIVERY_CHARGE_RULES]: false,
  [StoreFeatureKey.PRODUCT_SALE_RULES]: false,
  [StoreFeatureKey.ERP_INTEGRATIONS]: false,
  [StoreFeatureKey.REFILL_REMINDERS]: false,
}

export const INDUSTRY_DEFAULT_FEATURES: Record<StoreIndustry, StoreFeatureMap> = {
  [StoreIndustry.PHARMACY]: {
    [StoreFeatureKey.BRANDS]: true,
    [StoreFeatureKey.MEGA_MENU]: true,
    [StoreFeatureKey.HOME_BUILDER]: true,
    [StoreFeatureKey.DELIVERY_SLOTS]: true,
    [StoreFeatureKey.DELIVERY_CHARGE_RULES]: true,
    [StoreFeatureKey.PRODUCT_SALE_RULES]: true,
    [StoreFeatureKey.ERP_INTEGRATIONS]: true,
    [StoreFeatureKey.REFILL_REMINDERS]: true,
  },
  [StoreIndustry.BEAUTY]: {
    ...ALL_OFF,
    [StoreFeatureKey.BRANDS]: true,
    [StoreFeatureKey.MEGA_MENU]: true,
    [StoreFeatureKey.HOME_BUILDER]: true,
  },
  [StoreIndustry.GROCERY]: { ...ALL_OFF },
  [StoreIndustry.FASHION]: { ...ALL_OFF },
  [StoreIndustry.ELECTRONICS]: { ...ALL_OFF },
  [StoreIndustry.BAKERY]: { ...ALL_OFF },
  [StoreIndustry.RESTAURANT]: { ...ALL_OFF },
  [StoreIndustry.OTHER]: { ...ALL_OFF },
}

export function isStoreIndustry(value: unknown): value is StoreIndustry {
  return (
    typeof value === "string" &&
    (Object.values(StoreIndustry) as string[]).includes(value)
  )
}

export function isStoreFeatureKey(value: unknown): value is StoreFeatureKey {
  return (
    typeof value === "string" &&
    (Object.values(StoreFeatureKey) as string[]).includes(value)
  )
}

export function normalizeFeatureOverrides(
  raw: unknown
): StoreFeatureOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {}
  }
  const result: StoreFeatureOverrides = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isStoreFeatureKey(k) && typeof v === "boolean") {
      result[k] = v
    }
  }
  return result
}

export function resolveStoreFeatures(
  industry: StoreIndustry | string | null | undefined,
  rawOverrides?: unknown
): {
  industry: StoreIndustry | null
  defaults: StoreFeatureMap
  overrides: StoreFeatureOverrides
  features: StoreFeatureMap
} {
  const validIndustry = isStoreIndustry(industry) ? industry : null
  const defaults: StoreFeatureMap = validIndustry
    ? { ...INDUSTRY_DEFAULT_FEATURES[validIndustry] }
    : { ...ALL_OFF }
  const overrides = normalizeFeatureOverrides(rawOverrides)
  const features: StoreFeatureMap = { ...defaults }

  for (const key of Object.values(StoreFeatureKey)) {
    if (overrides[key] !== undefined) {
      features[key] = overrides[key] as boolean
    }
  }

  return {
    industry: validIndustry,
    defaults,
    overrides,
    features,
  }
}
