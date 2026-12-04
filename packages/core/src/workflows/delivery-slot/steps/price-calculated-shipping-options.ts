import {
  CalculateShippingOptionPriceDTO,
  IFulfillmentModuleService,
  ShippingOptionDTO,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ShippingOptionPriceType,
} from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"

import { buildDeliveryChargeContext } from "../utils/delivery-charge-context"

export type EnrichShippingMethodOptionsInput = {
  cart_id: string
  options: { id: string; data?: Record<string, unknown> }[]
}

/**
 * Enriches `options[].data` with `delivery_charge_context` for calculated-price
 * shipping options before `listShippingOptionsForCartWithPricingWorkflow` calls
 * the fulfillment provider's `calculatePrice`.
 */
export const enrichCalculatedShippingMethodDataStep = createStep(
  "enrich-calculated-shipping-method-data",
  async (input: EnrichShippingMethodOptionsInput, { container }) => {
    if (!input.options.length) {
      return new StepResponse(input.options)
    }

    const optionIds = input.options.map((o) => o.id)
    const { data: soRows } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "shipping_option",
        fields: [
          "id",
          "price_type",
          "seller.id",
          "service_zone.fulfillment_set.location.id",
        ],
        filters: { id: optionIds },
      })

    const soById = new Map(
      (
        soRows as {
          id: string
          price_type?: string
          seller?: { id?: string } | null
          service_zone?: {
            fulfillment_set?: { location?: { id?: string } | null } | null
          } | null
        }[]
      ).map((row) => [row.id, row])
    )

    const enriched = await Promise.all(
      input.options.map(async (opt) => {
        const so = soById.get(opt.id)
        if (
          !so ||
          so.price_type !== ShippingOptionPriceType.CALCULATED ||
          !so.seller?.id
        ) {
          return opt
        }

        const chargeContext = await buildDeliveryChargeContext(container, {
          cart_id: input.cart_id,
          seller_id: so.seller.id,
          stock_location_id:
            so.service_zone?.fulfillment_set?.location?.id ?? null,
        })

        return {
          ...opt,
          data: {
            ...(opt.data ?? {}),
            delivery_charge_context: chargeContext,
          },
        }
      })
    )

    return new StepResponse(enriched)
  }
)

export type SellerShippingOptionForCalc = ShippingOptionDTO & {
  amount?: number
  is_tax_inclusive?: boolean
  insufficient_inventory?: boolean
  calculated_price?: unknown
  seller?: { id?: string } | null
  service_zone?: {
    fulfillment_set?: { location?: { id?: string } | null } | null
  } | null
}

export type PriceCalculatedSellerShippingOptionsInput = {
  cart_id: string
  shipping_options: SellerShippingOptionForCalc[]
}

/**
 * Computes prices for `price_type === "calculated"` options returned by
 * `listSellerShippingOptionsForCartWorkflow` via the fulfillment module's
 * `calculateShippingOptionsPrices`. Flat-rate options pass through unchanged.
 */
export const priceCalculatedSellerShippingOptionsStep = createStep(
  "price-calculated-seller-shipping-options",
  async (input: PriceCalculatedSellerShippingOptionsInput, { container }) => {
    const calculatedIndexes: number[] = []
    input.shipping_options.forEach((so, index) => {
      if (so.price_type === ShippingOptionPriceType.CALCULATED) {
        calculatedIndexes.push(index)
      }
    })

    if (!calculatedIndexes.length) {
      return new StepResponse(input.shipping_options)
    }

    const fulfillment = container.resolve<IFulfillmentModuleService>(
      Modules.FULFILLMENT
    )

    const calcInputs: CalculateShippingOptionPriceDTO[] = await Promise.all(
      calculatedIndexes.map(async (idx) => {
        const so = input.shipping_options[idx]
        const sellerId = so.seller?.id
        const locationId =
          so.service_zone?.fulfillment_set?.location?.id ?? null

        const chargeContext = sellerId
          ? await buildDeliveryChargeContext(container, {
              cart_id: input.cart_id,
              seller_id: sellerId,
              stock_location_id: locationId,
            })
          : null

        return {
          id: so.id,
          provider_id: so.provider_id,
          optionData: (so.data ?? {}) as Record<string, unknown>,
          data: chargeContext ? { delivery_charge_context: chargeContext } : {},
          context: {
            id: input.cart_id,
          } as unknown as CalculateShippingOptionPriceDTO["context"],
        }
      })
    )

    const calculatedPrices =
      await fulfillment.calculateShippingOptionsPrices(calcInputs)

    const updated = [...input.shipping_options]
    calculatedIndexes.forEach((optIdx, priceIdx) => {
      const price = calculatedPrices[priceIdx]
      if (price) {
        updated[optIdx] = {
          ...updated[optIdx],
          amount: price.calculated_amount,
          is_tax_inclusive: !!price.is_calculated_price_tax_inclusive,
          calculated_price: price,
        }
      }
    })

    return new StepResponse(updated)
  }
)
