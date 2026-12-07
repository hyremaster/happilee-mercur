import {
  CalculatedShippingOptionPrice,
  CalculateShippingOptionPriceDTO,
  CreateFulfillmentResult,
  FulfillmentOption,
} from "@medusajs/framework/types"
import {
  AbstractFulfillmentProviderService,
  ModuleProvider,
  Modules,
} from "@medusajs/framework/utils"

import {
  ChargeSlotType,
  DeliveryChargeRuleLike,
  calculateDeliveryCharge,
} from "../../modules/delivery-slot/utils/delivery-charge"

type EmbeddedChargeContext = {
  rule?: DeliveryChargeRuleLike | null
  subtotal?: number
  distance_km?: number | null
  slot_type?: ChargeSlotType | null
}

/**
 * Calculated-price fulfillment provider driven by per-seller
 * `DeliveryChargeRule`s (P06 §4, FR-DCH-001..003, FR-DEL-008).
 *
 * The cart workflows enrich `data.delivery_charge_context` with the seller's
 * active rule, branch distance, cart subtotal, and chosen slot type before
 * invoking `calculatePrice`, keeping this provider stateless and compatible
 * with Medusa's isolated module container and native shipping promotions.
 */
export class LocalDeliveryFulfillmentProviderService extends AbstractFulfillmentProviderService {
  static identifier = "local-delivery"

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return [
      { id: "local-delivery-standard" },
      { id: "local-delivery-return", is_return: true },
    ]
  }

  async validateOption(_data: Record<string, unknown>): Promise<boolean> {
    return true
  }

  async validateFulfillmentData(
    _optionData: Record<string, unknown>,
    data: Record<string, unknown>,
    _context: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    return { ...(data ?? {}) }
  }

  async canCalculate(): Promise<boolean> {
    return true
  }

  async calculatePrice(
    optionData: CalculateShippingOptionPriceDTO["optionData"],
    data: CalculateShippingOptionPriceDTO["data"],
    context: CalculateShippingOptionPriceDTO["context"]
  ): Promise<CalculatedShippingOptionPrice> {
    const contextItems = (
      context as
        | { items?: { unit_price?: number | string; quantity?: number | string }[] }
        | undefined
    )?.items
    const liveSubtotal = Array.isArray(contextItems)
      ? contextItems.reduce((sum, item) => {
          const unit = Number(item.unit_price ?? 0)
          const qty = Number(item.quantity ?? 0)
          return Number.isFinite(unit) && Number.isFinite(qty) && unit > 0 && qty > 0
            ? sum + unit * qty
            : sum
        }, 0)
      : undefined

    const embedded = (data as { delivery_charge_context?: EmbeddedChargeContext } | undefined)
      ?.delivery_charge_context

    if (embedded && embedded.rule) {
      const result = calculateDeliveryCharge({
        rule: embedded.rule,
        subtotal: liveSubtotal ?? embedded.subtotal ?? 0,
        distance_km: embedded.distance_km ?? null,
        slot_type: embedded.slot_type ?? "standard",
      })
      return {
        calculated_amount: result.amount,
        is_calculated_price_tax_inclusive: true,
      }
    }

    // Fallback if called outside our enriched cart workflows (e.g. direct option rule).
    const fallbackRule = (optionData as { rule?: DeliveryChargeRuleLike } | undefined)?.rule
    if (fallbackRule) {
      const result = calculateDeliveryCharge({
        rule: fallbackRule,
        subtotal: liveSubtotal ?? 0,
      })
      return {
        calculated_amount: result.amount,
        is_calculated_price_tax_inclusive: true,
      }
    }

    const defaultAmount = Number(
      (optionData as { default_amount?: unknown } | undefined)?.default_amount ?? 0
    )
    return {
      calculated_amount: Number.isFinite(defaultAmount) && defaultAmount >= 0 ? defaultAmount : 0,
      is_calculated_price_tax_inclusive: true,
    }
  }

  async createFulfillment(): Promise<CreateFulfillmentResult> {
    return { data: {}, labels: [] }
  }

  async cancelFulfillment(): Promise<Record<string, unknown>> {
    return {}
  }

  async createReturnFulfillment(): Promise<CreateFulfillmentResult> {
    return { data: {}, labels: [] }
  }
}

export default ModuleProvider(Modules.FULFILLMENT, {
  services: [LocalDeliveryFulfillmentProviderService],
})
