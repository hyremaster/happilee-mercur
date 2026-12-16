import type { TFunction } from "i18next"

/** A POS provider's name for people, e.g. GoFrugal. */
export const providerName = (t: TFunction, id: string | null | undefined) =>
  id ? t(`storePricing.provider.${id}`, { defaultValue: id.charAt(0).toUpperCase() + id.slice(1) }) : t("storePricing.provider.default")
