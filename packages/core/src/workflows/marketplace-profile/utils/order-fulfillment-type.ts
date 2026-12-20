import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

export type OrderFulfillmentType = "delivery" | "pickup"

type ShippingMethodRow = {
  name?: string | null
  shipping_option?: {
    service_zone?: { fulfillment_set?: { type?: string | null } | null } | null
  } | null
}

/** Delivery or pickup, from a shipping method's fulfilment set type, else its name. */
export function fulfillmentTypeOfMethods(
  methods: ShippingMethodRow[] | null | undefined
): OrderFulfillmentType | null {
  for (const m of methods ?? []) {
    const type = m?.shipping_option?.service_zone?.fulfillment_set?.type
    if (type === "pickup") return "pickup"
    if (type === "shipping" || type === "delivery") return "delivery"
  }
  for (const m of methods ?? []) {
    if (typeof m?.name === "string") {
      return /pick\s*-?\s*up/i.test(m.name) ? "pickup" : "delivery"
    }
  }
  return null
}

/** An order's shipping methods with their shipping option's fulfilment set (two queries: the option isn't a relation of the method). */
export async function loadOrderShippingMethods(
  container: MedusaContainer,
  orderId: string
): Promise<Array<ShippingMethodRow & { location_id: string | null }>> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "shipping_methods.name", "shipping_methods.shipping_option_id"],
    filters: { id: orderId },
  })
  const methods =
    (data[0] as { shipping_methods?: Array<{ name?: string | null; shipping_option_id?: string | null }> } | undefined)
      ?.shipping_methods ?? []
  const optionIds = methods.map((m) => m.shipping_option_id).filter((id): id is string => !!id)
  const { data: options } = optionIds.length
    ? await query.graph({
        entity: "shipping_option",
        fields: ["id", "service_zone.fulfillment_set.type", "service_zone.fulfillment_set.location.id"],
        filters: { id: optionIds },
      })
    : { data: [] as unknown[] }
  const byId = new Map(
    (options as Array<{ id: string; service_zone?: { fulfillment_set?: { type?: string | null; location?: { id?: string } | null } | null } | null }>).map(
      (o) => [o.id, o]
    )
  )
  return methods.map((m) => {
    const option = m.shipping_option_id ? byId.get(m.shipping_option_id) : undefined
    return {
      name: m.name,
      shipping_option: option ? { service_zone: { fulfillment_set: { type: option.service_zone?.fulfillment_set?.type ?? null } } } : null,
      location_id: option?.service_zone?.fulfillment_set?.location?.id ?? null,
    }
  })
}

/** Whether an order is delivered to the customer or picked up at the branch. */
export async function resolveOrderFulfillmentType(
  container: MedusaContainer,
  orderId: string
): Promise<OrderFulfillmentType | null> {
  return fulfillmentTypeOfMethods(await loadOrderShippingMethods(container, orderId))
}
